import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { DeckToggle } from '@/components/DeckToggle';
import { AddressCard } from '@/components/AddressCard';
import { SecondQuestionNote } from '@/components/SecondQuestionNote';
import { ReminderPrompt } from '@/components/Banners';
import { ReadingView } from '@/components/ReadingView';
import { ShareFriendButton } from '@/components/ShareFriendButton';
import { Shuffle } from '@/components/Shuffle';
import { Body, Button, Frame, Heading, Screen } from '@/components/ui';
import type { DeckId } from '@/decks';
import { ApiError, readingErrorText, requestReading, warmDiaryCache, type Reading } from '@/lib/api';
import { crisisNote } from '@/lib/crisisCopy';
import { isCrisis } from '@/lib/safety';
import { defaultDeckOf } from '@/lib/goalFlow';
import { loadReadingIntent } from '@/lib/readingIntent';
import { useApp } from '@/lib/state';
import { track } from '@/lib/track';
import { confirmCheckout, formatMoney, getWebPlans, startCheckout, type WebPlans } from '@/lib/webBilling';
import { market } from '@/markets';
import { colors, fonts, radius, space } from '@/theme';

const ASK_KEY = 'ask_reading_v1';

export default function Ask() {
  const { premium, freeLeft, setFreeLeft, refreshRitual, profile } = useApp();
  const s = market.strings.ask;
  const params = useLocalSearchParams<{ q?: string; deck?: string; checkout?: string; session_id?: string; autorun?: string }>();
  const returning = params.checkout === 'success' && !!params.session_id;
  const [deckPick, setDeckPick] = useState<DeckId | null>(
    params.deck === 'cigano' || params.deck === 'tarot' ? params.deck : null,
  );
  const deck: DeckId = deckPick ?? defaultDeckOf(profile.deckPref);
  const [question, setQuestion] = useState(typeof params.q === 'string' ? params.q.slice(0, 300) : '');
  useEffect(() => {
    if (params.deck === 'cigano' || params.deck === 'tarot') return;
    let cancel = false;
    loadReadingIntent().then((intent) => {
      if (cancel || !intent) return;
      if (intent.deck) setDeckPick(intent.deck);
      if (intent.q) setQuestion((prev) => prev || intent.q || '');
    });
    return () => { cancel = true; };
  }, [params.deck]);
  const [loading, setLoading] = useState(returning);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [readingRevealed, setReadingRevealed] = useState(false);
  const [out, setOut] = useState(false); // out of questions: show the inline offer, keep the question
  const [plans, setPlans] = useState<WebPlans | null>(null);
  const [paying, setPaying] = useState(false);
  const autoran = useRef(false);
  const inflight = useRef(false);

  useEffect(() => {
    if (Platform.OS === 'web') getWebPlans().then(setPlans);
  }, []);

  // A remount (the navigator resetting, a reload) must put her back on the reading she just finished.
  useEffect(() => {
    if (returning || params.autorun === '1') return;
    let cancel = false;
    AsyncStorage.getItem(ASK_KEY).then((raw) => {
      if (cancel || !raw) return;
      try {
        const saved = JSON.parse(raw) as { reading?: Reading; question?: string; deck?: DeckId; at?: number };
        if (!saved.reading?.text || !saved.at || Date.now() - saved.at > 30 * 60 * 1000) return;
        setReading(saved.reading);
        if (saved.question) setQuestion(saved.question);
        if (saved.deck === 'cigano' || saved.deck === 'tarot') setDeckPick(saved.deck);
      } catch { /* ignore a bad cache */ }
    });
    return () => { cancel = true; };
  }, [returning, params.autorun]);

  useEffect(() => {
    if (!reading?.text) return;
    AsyncStorage.setItem(ASK_KEY, JSON.stringify({ reading, question, deck, at: Date.now() })).catch(() => {});
  }, [reading, question, deck]);

  const run = useCallback(async (text: string, d: DeckId) => {
    if (inflight.current) return;
    inflight.current = true;
    setLoading(true);
    setError(null);
    try {
      const crisis = isCrisis(text);
      const started = Date.now();
      const r = await requestReading({ kind: 'ask', deck: d, question: text }, {
        onMeta: (partial) => {
          const wait = crisis ? 0 : Math.max(0, 2400 - (Date.now() - started));
          setTimeout(() => {
            setReading({ ...partial, text: partial.text || '' });
            setLoading(false);
          }, wait);
        },
        onText: (next) => setReading((prev) => (prev ? { ...prev, text: next } : prev)),
      });
      if (!crisis) {
        const wait = Math.max(0, 2400 - (Date.now() - started));
        if (wait) await new Promise((res) => setTimeout(res, wait));
      }
      if (typeof r.freeLeft === 'number') setFreeLeft(r.freeLeft);
      setReading(r);
      warmDiaryCache(r, 'ask', text);
      router.prefetch('/diary');
      setOut(false);
      if (!r.crisis && !isCrisis(text)) track('reading', { kind: 'ask', deck: d });
    } catch (e) {
      if (isCrisis(text)) {
        setOut(false);
        setReading({
          id: `crisis-local-${Date.now()}`,
          cards: [],
          positions: [],
          text: crisisNote(),
          crisis: true,
        });
        return;
      }
      setReading(null);
      const code = e instanceof ApiError ? e.code : 'generic';
      if (code === 'limit') {
        setFreeLeft(0);
        setOut(true);
        track('ask_limit');
      } else if (code === 'too_short') setError(s.tooShort);
      else setError(readingErrorText(e));
    } finally {
      inflight.current = false;
      setLoading(false);
    }
  }, [setFreeLeft, s.tooShort]);

  // Came from a paywall consulta: the credit is already on the account. Draw once, then drop the flag
  // so a refresh does not spend a second credit.
  useEffect(() => {
    if (params.autorun !== '1' || autoran.current) return;
    if (!premium && freeLeft <= 0) return;
    const text = (typeof params.q === 'string' ? params.q : question).trim();
    if (text.length < 8) return;
    const d = params.deck === 'cigano' ? 'cigano' : deck;
    const timer = setTimeout(() => {
      if (autoran.current) return;
      autoran.current = true;
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const u = new URL(window.location.href);
        u.searchParams.delete('autorun');
        window.history.replaceState(null, '', u.pathname + (u.search ? u.search : '') + u.hash);
      }
      run(text, d);
    }, 0);
    return () => clearTimeout(timer);
  }, [params.autorun, params.q, params.deck, premium, freeLeft, question, deck, run]);

  // Back from paying for the question pack: record it, then read the question she already typed.
  useEffect(() => {
    if (!returning || !params.session_id) return;
    confirmCheckout(params.session_id).then(async () => {
      await refreshRitual();
      const text = (typeof params.q === 'string' ? params.q : '').trim();
      if (text.length >= 8) run(text, params.deck === 'cigano' ? 'cigano' : 'tarot');
      else setLoading(false);
    });
  }, [returning, params.session_id, params.q, params.deck, refreshRitual, run]);

  const submit = () => {
    if (inflight.current || loading) return;
    if (question.trim().length < 8) return setError(s.tooShort);
    if (!premium && freeLeft <= 0 && !isCrisis(question)) {
      track('ask_limit');
      if (Platform.OS === 'web' && plans?.amounts.questions3) return setOut(true);
      return router.push({ pathname: '/paywall', params: { from: 'ask', q: question.trim() } });
    }
    run(question.trim(), deck);
  };

  const buyPack = async () => {
    setPaying(true);
    const path = `/ask?${new URLSearchParams({ q: question.trim(), deck }).toString()}`;
    const ok = await startCheckout('questions3', path);
    if (!ok) {
      setPaying(false);
      setError(market.strings.paywall.unavailable);
    }
  };

  if (loading && !reading) {
    return (
      <Screen scroll={false}>
        <Shuffle lines={market.strings.onboarding.shuffling} />
      </Screen>
    );
  }

  if (reading) {
    return (
      <Screen>
        <ReadingView
          reading={reading}
          question={question.trim()}
          onAllRevealed={() => setReadingRevealed(true)}
          onAgain={() => {
            AsyncStorage.removeItem(ASK_KEY).catch(() => {});
            setReading(null);
            setQuestion('');
            setReadingRevealed(false);
          }}
        />
        {!readingRevealed || reading.crisis || isCrisis(question) || reading.id === 'streaming' ? null : <AddressCard />}
        {!readingRevealed || reading.crisis || isCrisis(question) || reading.id === 'streaming' ? null : <ReminderPrompt moment="reading" />}
        {!readingRevealed || reading.crisis || isCrisis(question) || reading.id === 'streaming' || premium || freeLeft > 0 ? null : (
          <SecondQuestionNote question={question.trim()} />
        )}
      </Screen>
    );
  }

  return (
    <Screen>
      <DeckToggle deck={deck} onChange={setDeckPick} />
      <TextInput
        value={question}
        onChangeText={setQuestion}
        placeholder={s.placeholder}
        placeholderTextColor={colors.inkFaint}
        multiline
        maxLength={300}
        style={styles.box}
        autoFocus={!out}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {out && plans ? (
        <Frame>
          <View style={{ gap: space(3) }}>
            <Heading size={24} style={{ textAlign: 'center' }}>{s.packTitle}</Heading>
            <Body muted style={{ textAlign: 'center' }}>{s.packBody}</Body>
            <Button label={s.packCta(formatMoney(plans.amounts.questions3, plans))} onPress={buyPack} loading={paying} />
            <Text style={styles.note}>{s.packNote}</Text>
            <Button label={s.packPremium} variant="secondary" onPress={() => router.push({ pathname: '/paywall', params: { from: 'ask', q: question.trim() } })} />
          </View>
        </Frame>
      ) : (
        <>
          <Button label={s.submit} onPress={submit} />
          <Body muted italic style={{ textAlign: 'center' }}>
            {premium ? s.unlimited : freeLeft > 0 ? s.freeLeft(freeLeft) : market.strings.errors.limit}
          </Body>
        </>
      )}
      {out ? <SecondQuestionNote question={question.trim()} /> : null}
      {out ? <ShareFriendButton what="ask-limit" /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  box: {
    fontFamily: fonts.body, fontSize: 19, color: colors.ink, minHeight: 140, borderWidth: 1, borderColor: colors.ink,
    borderRadius: radius, paddingTop: space(6), paddingBottom: space(6), paddingHorizontal: space(4), textAlignVertical: 'top', backgroundColor: '#FBF6EE',
  },
  error: { fontFamily: fonts.bodyItalic, color: colors.danger, fontSize: 16 },
  note: { fontFamily: fonts.bodyItalic, color: colors.inkSoft, fontSize: 14, textAlign: 'center', marginTop: -space(1) },
});
