import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { DeckToggle } from '@/components/DeckToggle';
import { ShareFriendButton } from '@/components/ShareFriendButton';
import { TarotCard } from '@/components/TarotCard';
import { Body, Button, Choice, Heading, Kicker, Ornament, Portrait, Screen, WaxSeal } from '@/components/ui';
import type { DeckId } from '@/decks';
import { ADDRESS_ORDER, AddressCard, addressLabels, useSetAddress } from '@/components/AddressCard';
import { ApiError, claimInvite, readingErrorText, recoverAsk, requestReading, saveRemoteProfile, warmDiaryCache, type Reading } from '@/lib/api';
import type { Address } from '@/lib/profile';
import { markFirstDraw } from '@/lib/firstDraw';
import { crisisNote } from '@/lib/crisisCopy';
import { isCrisis } from '@/lib/safety';
import { shouldShowPaywallAfterOnboarding, shouldStartGoalFlowAfterOnboarding } from '@/lib/onboardingGate';
import { goalFlowEnabled, startGoalFlow } from '@/lib/goalFlow';
import { ReminderPrompt } from '@/components/Banners';
import { maskDate, parseBirthDate } from '@/lib/profile';
import { useApp } from '@/lib/state';
import { clearInvite, getInvite, isInvitedUser, markInvited, track, type InviteContext } from '@/lib/track';
import { loadReadingIntent } from '@/lib/readingIntent';
import { market, type Focus, type Relationship } from '@/markets';
import { colors, fonts, radius, space } from '@/theme';

const STEPS = ['welcome', 'age', 'name', 'birth', 'focus', 'rel', 'address', 'question', 'shuffle', 'reading', 'daily'] as const;
type Step = (typeof STEPS)[number];
const MIN_SHUFFLE_MS = 3800;
// Answers so far, so a reload (TikTok -> browser -> back) resumes instead of starting over.
const DRAFT_KEY = 'onboarding_draft_v1';
type Draft = { step: Step; name: string; birth: string; focus?: Focus; rel?: Relationship; address?: Address; question: string; deck: DeckId; reading?: Reading; dailyDone?: boolean };

export default function Onboarding() {
  const s = market.strings.onboarding;
  const { profile, updateProfile, setFreeLeft, refreshRitual, refreshPremium, freeLeft, premium, setGoalPending } = useApp();
  const [step, setStep] = useState<Step>(profile.ageOk ? 'name' : 'welcome');
  const [denied, setDenied] = useState(false);
  const [name, setName] = useState(profile.name ?? '');
  const [birth, setBirth] = useState('');
  const [birthError, setBirthError] = useState(false);
  const [focus, setFocus] = useState<Focus | undefined>(profile.focus);
  const [rel, setRel] = useState<Relationship | undefined>(profile.relationship);
  const [address, setAddress] = useState<Address | undefined>(profile.address);
  const setAddressPref = useSetAddress();
  const [question, setQuestion] = useState('');
  const [deck, setDeck] = useState<DeckId>('tarot');
  const [reading, setReading] = useState<Reading | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The free daily card, pulled after the question so the invite is already claimed and no paid credit is used.
  const [dailyCard, setDailyCard] = useState<Reading | null>(null);
  const [dailyError, setDailyError] = useState(false);
  const [dailyRate, setDailyRate] = useState<string | null>(null);
  const [dailyBusy, setDailyBusy] = useState(false);
  const [dailyFresh, setDailyFresh] = useState(false);
  const [dailyRevealed, setDailyRevealed] = useState(false);
  // Shuffle and the reading letter load with the draw, not with the welcome screen.
  const [ShuffleCard, setShuffleCard] = useState<typeof import('@/components/Shuffle').Shuffle | null>(null);
  const [ReadingCard, setReadingCard] = useState<typeof import('@/components/ReadingView').ReadingView | null>(null);
  // Browser back and a remount must not leave the finished reading. Set when she taps Continuar.
  const leaving = useRef(false);
  const leftReading = useRef(false);

  const [invite, setInvite] = useState<InviteContext | null>(null);
  useEffect(() => {
    getInvite().then((inv) => {
      setInvite(inv);
      if (inv) void markInvited();
      if (inv?.kind === 'casal') setQuestion(market.strings.invite.casalQuestion(inv.name));
    });
  }, []);
  // Restore a half-finished onboarding. If she was already waiting for her reading, ask again: the server hands
  // back the reading it already wrote for the same question, so nothing is lost or charged twice.
  const [hydrated, setHydrated] = useState(false);
  const resumeDraw = useRef(false);
  const resumeDaily = useRef(false);
  const dailyStarted = useRef(false);
  useEffect(() => {
    AsyncStorage.getItem(DRAFT_KEY).then(async (raw) => {
      try {
        const d = raw ? (JSON.parse(raw) as Omit<Draft, 'step'> & { step: string }) : null;
        if (d && ((STEPS as readonly string[]).includes(d.step) || d.step === 'notif')) {
          const step = (d.step === 'notif' ? 'question' : d.step) as Step;
          setName(d.name ?? '');
          setBirth(d.birth ?? '');
          setFocus(d.focus);
          setRel(d.rel);
          if (d.address === 'f' || d.address === 'm' || d.address === 'n') setAddress(d.address);
          if (d.question) setQuestion(d.question);
          setDeck(d.deck ?? 'tarot');
          // The reading was already drawn. Show it again instead of spending another question.
          if (step === 'daily') {
            if (d.reading?.text && Array.isArray(d.reading.cards)) setReading(d.reading);
            setStep('daily');
            if (d.dailyDone) resumeDaily.current = true;
          } else if (step === 'reading' && d.reading?.text && Array.isArray(d.reading.cards)) {
            const { ReadingView } = await import('@/components/ReadingView');
            setReadingCard(() => ReadingView);
            setReading(d.reading);
            warmDiaryCache(d.reading, 'ask', d.question);
            router.prefetch('/diary');
            setStep('reading');
          } else {
            const waiting = step === 'shuffle' || step === 'reading';
            if (waiting && (d.question ?? '').trim().length >= 8) resumeDraw.current = true;
            setStep(waiting ? 'question' : step === 'welcome' && profile.ageOk ? 'name' : step);
          }
        }
      } catch { /* corrupt draft: start fresh */ }
      const intent = await loadReadingIntent();
      const d = raw ? (() => { try { return JSON.parse(raw) as Draft; } catch { return null; } })() : null;
      const locked = d?.step === 'reading' || d?.step === 'daily' || d?.step === 'shuffle';
      if (intent && !locked) {
        if (intent.deck) setDeck(intent.deck);
        if (intent.focus) setFocus(intent.focus);
        if (intent.q && !(d?.question ?? '').trim()) setQuestion(intent.q);
      }
      setHydrated(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!hydrated || leftReading.current) return;
    if (step === 'reading' || step === 'daily') {
      if (step === 'reading' && !reading) return;
      const d: Draft = { step, name, birth, focus, rel, address, question, deck, reading: reading ?? undefined, dailyDone: !!dailyCard };
      AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(d)).catch(() => {});
      return;
    }
    const d: Draft = { step, name, birth, focus, rel, address, question, deck };
    AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(d)).catch(() => {});
  }, [hydrated, step, name, birth, focus, rel, address, question, deck, reading, dailyCard]);

  const idx = STEPS.indexOf(step);
  useEffect(() => {
    if (hydrated) track('onboarding_step', { step });
  }, [step, hydrated]);
  const go = (to: Step) => setStep(to);
  const back = () => idx > 0 && !['shuffle', 'reading', 'daily'].includes(step) && setStep(STEPS[idx - 1]);

  const drawFirstReading = async () => {
    setError(null);
    const { Shuffle } = await import('@/components/Shuffle');
    setShuffleCard(() => Shuffle);
    setStep('shuffle');
    const birthIso = parseBirthDate(birth) ?? undefined;
    await updateProfile({ name: name.trim(), birthDate: birthIso, focus, relationship: rel, address, addressAsked: !!address });
    const started = Date.now();
    const readingViewP = import('@/components/ReadingView');
    try {
      await saveRemoteProfile({ first_name: name.trim(), birth_date: birthIso, focus, relationship: rel });
      if (address) await setAddressPref(address, 'card');
      // Invite bookkeeping can run beside the draw: the first question uses the free credit, not the bonus.
      const inviteP = invite
        ? claimInvite(invite.code).then(async (ok) => {
          track('invite_claimed', { ok, kind: invite.kind });
          await clearInvite();
        }).catch(() => {})
        : Promise.resolve();
      let r: Reading;
      try {
        r = await requestReading({ kind: 'ask', deck, question: question.trim() }, {
          onMeta: (partial) => {
            const wait = Math.max(0, MIN_SHUFFLE_MS - (Date.now() - started));
            setTimeout(() => {
              void readingViewP.then(({ ReadingView }) => {
                setReadingCard(() => ReadingView);
                setReading({ ...partial, text: partial.text || '' });
                setStep('reading');
              });
            }, wait);
          },
          onText: (text) => setReading((prev) => (prev ? { ...prev, text } : prev)),
        });
      } catch (e) {
        // "limit" on the first reading means the server already wrote it and the phone missed the answer.
        const lost = e instanceof ApiError && e.code === 'limit' ? await recoverAsk(question, deck) : null;
        if (!lost) throw e;
        r = lost;
      }
      await inviteP;
      // The reading's freeLeft is counted before the invite bonus lands. Refresh so the paywall sees the bonus.
      if (invite) await refreshRitual();
      const crisis = r.crisis || isCrisis(question.trim());
      const [{ ReadingView }] = await Promise.all([
        readingViewP,
        crisis ? Promise.resolve() : new Promise((res) => setTimeout(res, Math.max(0, MIN_SHUFFLE_MS - (Date.now() - started)))),
      ]);
      if (typeof r.freeLeft === 'number') setFreeLeft(r.freeLeft);
      const shown = crisis && !r.crisis
        ? { ...r, crisis: true, cards: [], positions: [], text: crisisNote() }
        : r;
      // Write the reading down before anything that can remount this screen, and stay here until she leaves.
      const saved: Draft = { step: 'reading', name, birth, focus, rel, address, question, deck, reading: shown };
      await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(saved)).catch(() => {});
      setReadingCard(() => ReadingView);
      setReading(shown);
      if (!crisis) {
        track('reading', { kind: 'ask', deck, onboarding: true });
        warmDiaryCache(shown, 'ask', question.trim());
        router.prefetch('/diary');
      }
      setStep('reading');
    } catch (e) {
      if (isCrisis(question.trim())) {
        const { ReadingView } = await import('@/components/ReadingView');
        setReadingCard(() => ReadingView);
        const shown: Reading = {
          id: `crisis-local-${Date.now()}`,
          cards: [],
          positions: [],
          text: crisisNote(),
          crisis: true,
        };
        await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify({ step: 'reading', name, birth, focus, rel, address, question, deck, reading: shown } satisfies Draft)).catch(() => {});
        setReading(shown);
        setStep('reading');
        return;
      }
      setReading(null);
      setStep('shuffle');
      setError(readingErrorText(e));
    }
  };

  useEffect(() => {
    if (step === 'question') void import('@/components/Shuffle');
  }, [step]);
  useEffect(() => {
    if (hydrated && resumeDraw.current) {
      resumeDraw.current = false;
      drawFirstReading();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // Carta do dia is free and cached: a reload after the pull returns the same card and does not spend a question.
  const drawDailyCard = async (fresh: boolean) => {
    if (dailyBusy || dailyStarted.current) return;
    dailyStarted.current = true;
    setDailyBusy(true);
    setDailyError(false);
    setDailyRate(null);
    try {
      const d = await requestReading({ kind: 'daily' }, {
        onMeta: (partial) => {
          if (partial.cards?.[0]) {
            setDailyFresh(fresh);
            // A fresh card starts face-down. Once she has flipped it, later stream
            // updates must not hide the share button by marking it unrevealed again.
            setDailyRevealed((was) => was || !fresh);
            setDailyCard({ ...partial, text: partial.text || '' });
          }
        },
        onText: (text) => setDailyCard((prev) => (prev ? { ...prev, text } : prev)),
      });
      if (!d.cards?.[0]) throw new Error('empty');
      await markFirstDraw();
      if (fresh) track('daily_open', { onboarding: true, streak: d.streak });
      setDailyFresh(fresh);
      setDailyRevealed((was) => was || !fresh);
      setDailyCard(d);
      warmDiaryCache(d, 'daily');
      router.prefetch('/diary');
    } catch (e) {
      dailyStarted.current = false;
      setDailyError(true);
      setDailyRate(e instanceof ApiError && e.code === 'rate' ? readingErrorText(e) : null);
    } finally {
      setDailyBusy(false);
    }
  };

  useEffect(() => {
    if (!hydrated || !resumeDaily.current) return;
    resumeDaily.current = false;
    drawDailyCard(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // The daily card follows the first reading on its own, so the person does not have to hunt for a second tap.
  useEffect(() => {
    if (step !== 'daily') return;
    void import('./goal');
    void import('./index');
    void import('./paywall');
  }, [step]);
  useEffect(() => {
    if (!hydrated || step !== 'daily' || dailyCard || dailyBusy || resumeDaily.current) return;
    drawDailyCard(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, step]);

  // A finished reading stays on screen until she taps Continuar. Browser back must not dump her on home.
  useEffect(() => {
    if (Platform.OS !== 'web' || (step !== 'reading' && step !== 'daily') || typeof window === 'undefined') return;
    const trap = () => {
      if (leaving.current) return;
      window.history.pushState({ donaReading: 1 }, '', window.location.href);
    };
    trap();
    window.addEventListener('popstate', trap);
    return () => window.removeEventListener('popstate', trap);
  }, [step]);

  // Opening onboarding again after she already left the reading: home, not a second copy of the form.
  useEffect(() => {
    if (!hydrated || !profile.onboarded || leftReading.current) return;
    if (step === 'reading' && reading) return;
    if (step === 'daily') return;
    router.replace('/');
  }, [hydrated, profile.onboarded, step, reading]);

  const finishOnboarding = async () => {
    if (leaving.current) return;
    leaving.current = true;
    leftReading.current = true;
    await AsyncStorage.removeItem(DRAFT_KEY).catch(() => {});
    const crisis = !!(reading?.crisis || isCrisis(question));
    const paid = premium || await refreshPremium();
    const invited = isInvitedUser() || !!invite;
    // Goal flow first, while onboarded is still false, so a reload cannot skip it and land on home.
    // Invited people see it too. Skip later goes home and keeps every free or bonus question.
    if (shouldStartGoalFlowAfterOnboarding({ enabled: goalFlowEnabled(), crisis, premium: paid })) {
      const ritual = crisis ? null : await refreshRitual();
      const left = typeof ritual?.freeLeft === 'number' ? ritual.freeLeft : freeLeft;
      track('onboarding_complete', { crisis, premium: paid, freeLeft: left, invited });
      await startGoalFlow();
      setGoalPending(true);
      await updateProfile({ onboarded: true });
      track('onboarding_exit', { to: 'goal', freeLeft: left });
      router.replace('/goal');
      return;
    }
    const ritual = crisis ? null : await refreshRitual();
    const left = typeof ritual?.freeLeft === 'number' ? ritual.freeLeft : freeLeft;
    track('onboarding_complete', { crisis, premium: paid, freeLeft: left, invited });
    await updateProfile({ onboarded: true });
    // Mexico, paying users, and a crisis reply keep the old gate: paywall only when no question is left.
    const toPaywall = shouldShowPaywallAfterOnboarding(crisis, left) && !paid;
    track('onboarding_exit', { to: toPaywall ? 'paywall' : 'home', freeLeft: left });
    if (toPaywall) router.replace({ pathname: '/paywall', params: { from: 'onboarding' } });
    else router.replace('/');
  };

  // While restoring, show nothing rather than flash the first step.
  if (!hydrated) return <Screen edges={['top', 'bottom']} scroll={false} dismissBootScreen={false}><View /></Screen>;

  // ---------- Steps ----------
  if (step === 'welcome') {
    return (
      <Screen edges={['top', 'bottom']} scroll={false}>
        <View style={styles.center}>
          <Portrait size={150} />
          <Kicker>{market.persona.title}</Kicker>
          <Heading size={40} style={{ textAlign: 'center' }}>
            {invite ? (invite.kind === 'casal' ? market.strings.invite.welcomeCasal(invite.name) : market.strings.invite.welcomeFriend(invite.name)) : s.welcomeTitle}
          </Heading>
          <Ornament />
          <Body style={{ textAlign: 'center' }}>{invite?.kind === 'casal' ? market.strings.invite.casalBody : s.welcomeBody}</Body>
          <Body muted italic style={{ textAlign: 'center' }}>{market.strings.reading.aiNote}</Body>
          {invite ? <Body italic style={{ textAlign: 'center', color: colors.oxblood }}>{market.strings.invite.giftLine}</Body> : null}
        </View>
        <Button label={s.start} onPress={() => go('age')} />
      </Screen>
    );
  }

  if (step === 'shuffle') {
    return (
      <Screen edges={['top', 'bottom']} scroll={false}>
        <View style={styles.center}>
          {error ? (
            <>
              <Body style={{ textAlign: 'center' }}>{error}</Body>
              <Button label={s.next} onPress={drawFirstReading} />
            </>
          ) : ShuffleCard ? (
            <ShuffleCard lines={s.shuffling} />
          ) : null}
        </View>
      </Screen>
    );
  }

  if (step === 'reading' && reading && ReadingCard) {
    return (
      <Screen edges={['top', 'bottom']}>
        <Kicker>{market.persona.name}</Kicker>
        <ReadingCard
          reading={reading}
          question={question.trim()}
          after={reading.crisis || isCrisis(question) ? null : (
            <>
              <AddressCard />
              <ReminderPrompt moment="reading" />
              <Body muted italic style={{ textAlign: 'center' }}>{s.dailyBridge}</Body>
              <Button label={s.afterReading} onPress={() => setStep('daily')} />
            </>
          )}
        />
        {(reading.crisis || isCrisis(question)) && reading.id !== 'streaming' ? (
          <Button label={s.next} onPress={finishOnboarding} />
        ) : null}
      </Screen>
    );
  }

  if (step === 'daily') {
    const card = dailyCard?.cards[0];
    return (
      <Screen edges={['top', 'bottom']}>
        <Kicker>{market.persona.name}</Kicker>
        <Heading size={36}>{s.dailyTitle}</Heading>
        {dailyCard ? null : <Body>{s.dailyBody}</Body>}
        <View style={{ alignItems: 'center', gap: space(4) }}>
          {card ? (
            <TarotCard
              key={card.key}
              card={card}
              width={150}
              faceDown={dailyFresh && !dailyRevealed}
              autoRevealMs={dailyFresh && !dailyRevealed ? 250 : undefined}
              onRevealed={() => setDailyRevealed(true)}
              showName={false}
            />
          ) : (
            <TarotCard key="daily-pending" width={150} faceDown onPress={dailyBusy ? undefined : () => drawDailyCard(true)} />
          )}
          {card ? (
            <View style={{ alignItems: 'center', gap: space(3) }}>
              <Text style={styles.cardName}>{market.deckNames[card.key]}</Text>
              {card.reversed ? <Text style={styles.reversed}>{market.strings.reading.reversed}</Text> : null}
              <WaxSeal size={48} glyph="I" />
              <Kicker>{market.strings.home.firstBadge}</Kicker>
              <Body muted italic style={{ textAlign: 'center' }}>{s.dailyEarned}</Body>
            </View>
          ) : null}
        </View>
        {dailyError && !dailyCard ? <Text style={styles.error}>{dailyRate ?? s.dailyError}</Text> : null}
        {dailyBusy && !dailyCard ? <Text style={styles.loading}>{market.strings.home.dailyLoading}</Text> : null}
        {dailyCard ? (
          <>
            {dailyRevealed ? <ShareFriendButton cards={dailyCard.cards} what="onboarding-daily" /> : null}
            {dailyRevealed ? <ReminderPrompt /> : null}
            <Button label={s.next} onPress={finishOnboarding} />
          </>
        ) : (
          <>
            <Button label={market.strings.home.dailyCta} onPress={() => drawDailyCard(true)} loading={dailyBusy} />
            {dailyError ? <Button label={s.dailySkip} variant="link" onPress={finishOnboarding} /> : null}
          </>
        )}
      </Screen>
    );
  }

  const nameOk = name.trim().length >= 2;
  const birthOk = birth.length === 10;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['top', 'bottom']}>
        <Progress index={idx} total={STEPS.length - 3} onBack={idx > 1 ? back : undefined} />

        {step === 'age' && (
          <>
            <Heading>{s.ageTitle}</Heading>
            <Body>{denied ? s.ageDenied : s.ageBody}</Body>
            {!denied && (
              <View style={styles.choices}>
                <Button
                  label={s.ageYes}
                  onPress={async () => {
                    await updateProfile({ ageOk: true });
                    go('name');
                  }}
                />
                <Button label={s.ageNo} variant="secondary" onPress={() => setDenied(true)} />
              </View>
            )}
          </>
        )}

        {step === 'name' && (
          <>
            <Heading>{s.nameTitle}</Heading>
            <TextInput
              autoFocus
              value={name}
              onChangeText={setName}
              placeholder={s.namePlaceholder}
              placeholderTextColor={colors.inkFaint}
              autoCapitalize="words"
              autoComplete="given-name"
              returnKeyType="next"
              onSubmitEditing={() => nameOk && go('birth')}
              style={styles.line}
              maxLength={40}
            />
            <Button label={s.next} onPress={() => go('birth')} disabled={!nameOk} />
          </>
        )}

        {step === 'birth' && (
          <>
            <Heading>{s.birthTitle}</Heading>
            <Body muted>{s.birthHint}</Body>
            <TextInput
              autoFocus
              value={birth}
              onChangeText={(t) => {
                setBirthError(false);
                setBirth(maskDate(t));
              }}
              placeholder={s.birthPlaceholder}
              placeholderTextColor={colors.inkFaint}
              keyboardType="number-pad"
              style={styles.line}
            />
            {birthError ? <Text style={styles.error}>{s.birthInvalid}</Text> : null}
            <Button
              label={s.next}
              disabled={!birthOk}
              onPress={() => (parseBirthDate(birth) ? go('focus') : setBirthError(true))}
            />
          </>
        )}

        {step === 'focus' && (
          <>
            <Heading>{s.focusTitle}</Heading>
            <View style={styles.choices}>
              {(Object.keys(s.focus) as Focus[]).map((f) => (
                <Choice key={f} label={s.focus[f]} selected={focus === f} onPress={() => { setFocus(f); setTimeout(() => go('rel'), 180); }} />
              ))}
            </View>
          </>
        )}

        {step === 'rel' && (
          <>
            <Heading>{s.relTitle}</Heading>
            <View style={styles.choices}>
              {(Object.keys(s.rel) as Relationship[]).map((r) => (
                <Choice key={r} label={s.rel[r]} selected={rel === r} onPress={() => { setRel(r); setTimeout(() => go(profile.address ? 'question' : 'address'), 180); }} />
              ))}
            </View>
          </>
        )}

        {step === 'address' && (
          <>
            <Heading>{s.addressTitle}</Heading>
            <Body muted>{s.addressHint}</Body>
            <View style={styles.choices}>
              {ADDRESS_ORDER.map((k) => (
                <Choice
                  key={k}
                  label={addressLabels()[k]}
                  selected={address === k}
                  onPress={() => {
                    setAddress(k);
                    void setAddressPref(k, 'card');
                    setTimeout(() => go('question'), 180);
                  }}
                />
              ))}
            </View>
          </>
        )}

        {step === 'question' && (
          <>
            <Heading>{s.questionTitle(name.trim().split(' ')[0])}</Heading>
            <Body muted>{s.questionHint}</Body>
            <DeckToggle deck={deck} onChange={setDeck} />
            <TextInput
              value={question}
              onChangeText={setQuestion}
              placeholder={market.strings.ask.placeholder}
              placeholderTextColor={colors.inkFaint}
              multiline
              maxLength={300}
              style={styles.box}
            />
            <View style={{ gap: space(2) }}>
              {(s.suggestions[focus ?? 'self'] ?? []).map((q) => (
                <Pressable key={q} onPress={() => setQuestion(q)}>
                  <Text style={styles.suggestion}>— {q}</Text>
                </Pressable>
              ))}
            </View>
            <Button
              label={s.next}
              onPress={drawFirstReading}
              disabled={question.trim().length < 8}
            />
          </>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}

function Progress({ index, total, onBack }: { index: number; total: number; onBack?: () => void }) {
  return (
    <View style={styles.progressRow}>
      <Pressable onPress={onBack} hitSlop={16} style={{ width: 28, opacity: onBack ? 1 : 0 }} disabled={!onBack}>
        <Text style={{ fontSize: 26, color: colors.ink, fontFamily: fonts.body }}>‹</Text>
      </Pressable>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${Math.min(100, (index / total) * 100)}%` }]} />
      </View>
      <View style={{ width: 28 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space(4) },
  choices: { gap: space(3), marginTop: space(2) },
  line: {
    fontFamily: fonts.display, fontSize: 30, color: colors.ink, borderBottomWidth: 1, borderBottomColor: colors.ink,
    paddingVertical: space(2), marginVertical: space(2),
  },
  box: {
    fontFamily: fonts.body, fontSize: 19, color: colors.ink, minHeight: 120, borderWidth: 1, borderColor: colors.ink,
    borderRadius: radius, padding: space(4), textAlignVertical: 'top', backgroundColor: 'rgba(233,221,200,0.78)',
  },
  suggestion: { fontFamily: fonts.bodyItalic, fontSize: 18, color: colors.oxblood },
  error: { fontFamily: fonts.bodyItalic, color: colors.danger, fontSize: 16 },
  loading: { fontFamily: fonts.bodyItalic, color: colors.inkSoft, fontSize: 16, textAlign: 'center' },
  cardName: { fontFamily: fonts.display, fontSize: 30, color: colors.ink, lineHeight: 34, textAlign: 'center' },
  reversed: { fontFamily: fonts.bodyItalic, fontSize: 16, color: colors.inkSoft },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginBottom: space(4) },
  progressTrack: { flex: 1, height: 2, backgroundColor: colors.paperEdge },
  progressFill: { height: 2, backgroundColor: colors.oxblood },
});
