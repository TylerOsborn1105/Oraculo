import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Body, Button, Choice, Heading, Kicker, Screen } from '@/components/ui';
import {
  finishGoalFlow,
  GOAL_DECKS,
  GOAL_FREQUENCIES,
  GOAL_STEPS,
  GOAL_TOPICS,
  goalFlowEnabled,
  loadGoalFlow,
  saveGoalFlow,
  type GoalFlowState,
  type GoalStep,
} from '@/lib/goalFlow';
import { useApp } from '@/lib/state';
import { track } from '@/lib/track';
import { market, type GoalDeck, type GoalFrequency, type GoalTopic } from '@/markets';
import { colors, fonts, space } from '@/theme';

export default function GoalFlow() {
  const s = market.strings.goalFlow;
  const { premium, updateProfile, setGoalPending } = useApp();
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState<GoalStep>('topic');
  const [topic, setTopic] = useState<GoalTopic | undefined>();
  const [frequency, setFrequency] = useState<GoalFrequency | undefined>();
  const [deck, setDeck] = useState<GoalDeck | undefined>();
  const leaving = useRef(false);
  const viewed = useRef(false);

  useEffect(() => {
    // Home and the paywall are separate chunks. Load them while she answers, so skip and Topo still work offline.
    void import('./index');
    void import('./paywall');
  }, []);

  useEffect(() => {
    let cancel = false;
    (async () => {
      if (!goalFlowEnabled() || premium) {
        router.replace('/');
        return;
      }
      const saved = await loadGoalFlow();
      if (cancel) return;
      if (!saved || saved.status !== 'pending') {
        router.replace('/');
        return;
      }
      setStep(saved.step);
      setTopic(saved.answers.topic);
      setFrequency(saved.answers.frequency);
      setDeck(saved.answers.deck);
      if (!saved.viewed && !viewed.current) {
        viewed.current = true;
        track('goal_flow_view', { step: saved.step });
        await saveGoalFlow({ ...saved, viewed: true });
      }
      setReady(true);
    })();
    return () => { cancel = true; };
  }, [premium]);

  const persist = async (next: Partial<GoalFlowState> & { step?: GoalStep }) => {
    const prev = (await loadGoalFlow()) ?? { status: 'pending' as const, step: 'topic' as const, answers: {} };
    const state: GoalFlowState = {
      status: 'pending',
      step: next.step ?? prev.step,
      answers: {
        topic: next.answers?.topic ?? topic ?? prev.answers.topic,
        frequency: next.answers?.frequency ?? frequency ?? prev.answers.frequency,
        deck: next.answers?.deck ?? deck ?? prev.answers.deck,
      },
      viewed: true,
    };
    await saveGoalFlow(state);
    return state;
  };

  const goHome = async () => {
    if (leaving.current) return;
    leaving.current = true;
    await finishGoalFlow({ topic, frequency, deck });
    setGoalPending(false);
    router.replace('/');
  };

  const skip = async () => {
    if (leaving.current) return;
    track('goal_flow_skip', { step });
    if (step === 'commitment') track('goal_commitment', { result: 'skipped' });
    await goHome();
  };

  const pickTopic = async (value: GoalTopic) => {
    setTopic(value);
    track('goal_answer', { question: 'topic', answer: value });
    await persist({ step: 'frequency', answers: { topic: value } });
    setTimeout(() => setStep('frequency'), 180);
  };

  const pickFrequency = async (value: GoalFrequency) => {
    setFrequency(value);
    track('goal_answer', { question: 'frequency', answer: value });
    await persist({ step: 'deck', answers: { frequency: value } });
    setTimeout(() => setStep('deck'), 180);
  };

  const pickDeck = async (value: GoalDeck) => {
    setDeck(value);
    track('goal_answer', { question: 'deck', answer: value });
    await updateProfile({ deckPref: value });
    await persist({ step: 'commitment', answers: { deck: value } });
    setTimeout(() => setStep('commitment'), 180);
  };

  const accept = async () => {
    if (leaving.current) return;
    leaving.current = true;
    track('goal_commitment', { result: 'accepted', topic, frequency, deck });
    if (deck) await updateProfile({ deckPref: deck });
    await finishGoalFlow({ topic, frequency, deck });
    setGoalPending(false);
    router.replace({ pathname: '/paywall', params: { from: 'goal' } });
  };

  const back = () => {
    const idx = GOAL_STEPS.indexOf(step);
    if (idx <= 0) return;
    const prev = GOAL_STEPS[idx - 1];
    setStep(prev);
    void persist({ step: prev });
  };

  if (!ready) return <Screen edges={['top', 'bottom']} scroll={false}><View /></Screen>;

  const idx = GOAL_STEPS.indexOf(step);
  const commitTitle = frequency === 'doubt' ? s.commitTitleDoubt : s.commitTitle;

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.progressRow}>
        <Pressable onPress={back} hitSlop={16} style={{ width: 28, opacity: idx > 0 ? 1 : 0 }} disabled={idx <= 0}>
          <Text style={{ fontSize: 26, color: colors.ink, fontFamily: fonts.body }}>‹</Text>
        </Pressable>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${((idx + 1) / GOAL_STEPS.length) * 100}%` }]} />
        </View>
        <View style={{ width: 28 }} />
      </View>

      <Kicker>{market.persona.name}</Kicker>

      {step === 'topic' && (
        <>
          <Heading>{s.topicTitle}</Heading>
          <View style={styles.choices}>
            {GOAL_TOPICS.map((key) => (
              <Choice key={key} label={s.topic[key]} selected={topic === key} onPress={() => { void pickTopic(key); }} />
            ))}
          </View>
        </>
      )}

      {step === 'frequency' && (
        <>
          <Heading>{s.frequencyTitle}</Heading>
          <View style={styles.choices}>
            {GOAL_FREQUENCIES.map((key) => (
              <Choice key={key} label={s.frequency[key]} selected={frequency === key} onPress={() => { void pickFrequency(key); }} />
            ))}
          </View>
        </>
      )}

      {step === 'deck' && (
        <>
          <Heading>{s.deckTitle}</Heading>
          <View style={styles.choices}>
            {GOAL_DECKS.map((key) => (
              <Choice
                key={key}
                label={key === 'tarot' || key === 'cigano' ? market.deckLabels[key] : s.deck[key]}
                selected={deck === key}
                onPress={() => { void pickDeck(key); }}
              />
            ))}
          </View>
        </>
      )}

      {step === 'commitment' && (
        <>
          <Heading>{commitTitle}</Heading>
          <Body>{s.commitBody}</Body>
          <Body muted italic>{s.commitFine}</Body>
          <Button label={s.commitYes} onPress={() => { void accept(); }} />
        </>
      )}

      <Button label={s.skip} variant="link" onPress={() => { void skip(); }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  choices: { gap: space(3), marginTop: space(2) },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginBottom: space(4) },
  progressTrack: { flex: 1, height: 2, backgroundColor: colors.paperEdge },
  progressFill: { height: 2, backgroundColor: colors.oxblood },
});
