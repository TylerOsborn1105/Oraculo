import AsyncStorage from '@react-native-async-storage/async-storage';
import type { DeckId } from '@/decks';
import { market } from '@/markets';
import type { GoalDeck, GoalFrequency, GoalTopic } from '@/markets/types';

/** Bump when the screens or the questions change, so weekly reports can split versions. */
export const FLOW_VERSION = 'goal_v1';

export const GOAL_TOPICS: GoalTopic[] = ['love', 'work', 'self', 'decision', 'family'];
export const GOAL_FREQUENCIES: GoalFrequency[] = ['daily', 'few', 'doubt'];
export const GOAL_DECKS: GoalDeck[] = ['tarot', 'cigano', 'both'];
export const GOAL_STEPS = ['topic', 'frequency', 'deck', 'commitment'] as const;
export type GoalStep = (typeof GOAL_STEPS)[number];

export type GoalAnswers = {
  topic?: GoalTopic;
  frequency?: GoalFrequency;
  deck?: GoalDeck;
};

export type GoalFlowState = {
  status: 'pending' | 'done';
  step: GoalStep;
  answers: GoalAnswers;
  viewed?: boolean;
};

const KEY = 'goal_flow_v1';

export function goalFlowEnabled() {
  return market.goalFlowEnabled;
}

export function isGoalTopic(v: unknown): v is GoalTopic {
  return typeof v === 'string' && (GOAL_TOPICS as string[]).includes(v);
}
export function isGoalFrequency(v: unknown): v is GoalFrequency {
  return typeof v === 'string' && (GOAL_FREQUENCIES as string[]).includes(v);
}
export function isGoalDeck(v: unknown): v is GoalDeck {
  return typeof v === 'string' && (GOAL_DECKS as string[]).includes(v);
}
export function isGoalStep(v: unknown): v is GoalStep {
  return typeof v === 'string' && (GOAL_STEPS as readonly string[]).includes(v);
}

/** Ask screen default: "Os dois" still opens on Tarot, and the person can switch. */
export function defaultDeckOf(pref: GoalDeck | undefined): DeckId {
  return pref === 'cigano' ? 'cigano' : 'tarot';
}

export function shouldStartGoalFlow(opts: { enabled: boolean; crisis: boolean; premium: boolean }): boolean {
  if (!opts.enabled) return false;
  if (opts.crisis) return false;
  if (opts.premium) return false;
  return true;
}

function asState(raw: unknown): GoalFlowState | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Partial<GoalFlowState>;
  if (v.status !== 'pending' && v.status !== 'done') return null;
  const answers: GoalAnswers = {};
  if (isGoalTopic(v.answers?.topic)) answers.topic = v.answers.topic;
  if (isGoalFrequency(v.answers?.frequency)) answers.frequency = v.answers.frequency;
  if (isGoalDeck(v.answers?.deck)) answers.deck = v.answers.deck;
  return {
    status: v.status,
    step: isGoalStep(v.step) ? v.step : 'topic',
    answers,
    viewed: !!v.viewed,
  };
}

export async function loadGoalFlow(): Promise<GoalFlowState | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? asState(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export async function saveGoalFlow(state: GoalFlowState) {
  await AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
}

export async function startGoalFlow(): Promise<GoalFlowState> {
  const existing = await loadGoalFlow();
  if (existing?.status === 'pending') return existing;
  if (existing?.status === 'done') return existing;
  const next: GoalFlowState = { status: 'pending', step: 'topic', answers: {} };
  await saveGoalFlow(next);
  return next;
}

export async function finishGoalFlow(answers?: GoalAnswers) {
  const prev = await loadGoalFlow();
  await saveGoalFlow({
    status: 'done',
    step: prev?.step ?? 'commitment',
    answers: answers ?? prev?.answers ?? {},
    viewed: true,
  });
}

export function personalizedPaywall(opts: {
  name?: string;
  answers: GoalAnswers;
  invitedBonus: boolean;
}) {
  const copy = market.strings.goalFlow;
  const first = (opts.name ?? '').trim().split(' ')[0];
  const topic = opts.answers.topic ?? 'self';
  const frequency = opts.answers.frequency ?? 'daily';
  const deck = opts.answers.deck ?? 'tarot';
  return {
    title: copy.paywallTitle(first, topic),
    subtitle: copy.paywallSubtitle(deck, frequency),
    bullets: copy.paywallBullets(topic, opts.invitedBonus),
    close: copy.paywallClose,
  };
}
