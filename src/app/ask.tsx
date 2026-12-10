import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { DeckToggle } from '@/components/DeckToggle';
import { AddressCard } from '@/components/AddressCard';
import { ReadingView } from '@/components/ReadingView';
import { Shuffle } from '@/components/Shuffle';
import { Body, Button, Frame, Heading, Screen } from '@/components/ui';
import type { DeckId } from '@/decks';
import { ApiError, readingErrorText, requestReading, type Reading } from '@/lib/api';
import { isCrisis } from '@/lib/safety';
import { useApp } from '@/lib/state';
import { track } from '@/lib/track';
import { confirmCheckout, formatMoney, getWebPlans, startCheckout, type WebPlans } from '@/lib/webBilling';
import { market } from '@/markets';
import { colors, fonts, radius, space } from '@/theme';

export default function Ask() {
  const { premium, freeLeft, setFreeLeft, refreshRitual } = useApp();
  const s = market.strings.ask;
  const params = useLocalSearchParams<{ q?: string; deck?: string; checkout?: string; session_id?: string }>();
  const returning = params.checkout === 'success' && !!params.session_id;
  const [deck, setDeck] = useState<DeckId>(params.deck === 'cigano' ? 'cigano' : 'tarot');
  const [question, setQuestion] = useState(typeof params.q === 'string' ? params.q.slice(0, 300) : '');
  const [loading, setLoading] = useState(returning);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [out, setOut] = useState(false); // out of questions: show the inline offer, keep the question
  const [plans, setPlans] = useState<WebPlans | null>(null);
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web') getWebPlans().then(setPlans);
  }, []);

  const run = useCallback(async (text: string, d: DeckId) => {
    setLoading(true);
    setError(null);
    try {
      const crisis = isCrisis(text);
      const [r] = await Promise.all([
        requestReading({ kind: 'ask', deck: d, question: text }),
        // A crisis note should not sit behind the shuffle. Ordinary readings keep the pause.
        crisis ? Promise.resolve() : new Promise((res) => setTimeout(res, 2400)),
      ]);
      if (typeof r.freeLeft === 'number') setFreeLeft(r.freeLeft);
      setReading(r);
      setOut(false);
      if (!r.crisis && !isCrisis(text)) track('reading', { kind: 'ask', deck: d });
    } catch (e) {
      if (isCrisis(text)) {
        setOut(false);
        setReading({
          id: `crisis-local-${Date.now()}`,
          cards: [],
          positions: [],
          text: market.strings.reading.crisisNote,
          crisis: true,
        });
        return;
      }
      const code = e instanceof ApiError ? e.code : 'generic';
      if (code === 'limit') {
        setFreeLeft(0);
        setOut(true);
        track('ask_limit');
      } else if (code === 'too_short') setError(s.tooShort);
      else setError(readingErrorText(e));
    } finally {
      setLoading(false);
    }
  }, [setFreeLeft, s.tooShort]);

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

  if (loading) {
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
          onAgain={() => {
            setReading(null);
            setQuestion('');
          }}
        />
        {reading.crisis || isCrisis(question) ? null : <AddressCard />}
      </Screen>
    );
  }

  return (
    <Screen>
      <DeckToggle deck={deck} onChange={setDeck} />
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  box: {
    fontFamily: fonts.body, fontSize: 19, color: colors.ink, minHeight: 140, borderWidth: 1, borderColor: colors.ink,
    borderRadius: radius, padding: space(4), textAlignVertical: 'top', backgroundColor: 'rgba(255,255,255,0.35)',
  },
  error: { fontFamily: fonts.bodyItalic, color: colors.danger, fontSize: 16 },
  note: { fontFamily: fonts.bodyItalic, color: colors.inkSoft, fontSize: 14, textAlign: 'center', marginTop: -space(1) },
});
