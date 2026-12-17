import AsyncStorage from '@react-native-async-storage/async-storage';
import { market } from '@/markets';
import {
  countsAsReading,
  FEEDBACK_COOLDOWN_MS,
  nextSessionCount,
  type FeedbackPayload,
} from './feedbackGate';
import { looksLikeBot, ensureUser, supabase } from './supabase';

const SESSIONS_KEY = 'feedback_sessions_v1';
const SESSION_AT_KEY = 'feedback_session_at_v1';
const READINGS_KEY = 'feedback_readings_v1';
const SEEN_KEY = 'feedback_reading_ids_v1';
const HIDDEN_KEY = 'feedback_hidden_until_v1';

export type FeedbackGateState = {
  sessions: number;
  readings: number;
  hiddenUntil: number | null;
};

const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

/** The home card re-checks when a session, a reading, or a snooze is recorded. */
export function subscribeFeedback(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let sessionNoted = false;

/** Counts this launch toward the "2nd session" rule. Safe to call once per app start. */
export async function noteFeedbackSession(onboarded: boolean): Promise<void> {
  if (sessionNoted || looksLikeBot) return;
  sessionNoted = true;
  try {
    const [sessionsRaw, lastRaw] = await AsyncStorage.multiGet([SESSIONS_KEY, SESSION_AT_KEY]);
    const prev = Number(sessionsRaw[1] ?? '0');
    const lastAt = Number(lastRaw[1] ?? '0');
    const now = Date.now();
    const sessions = nextSessionCount(prev, Number.isFinite(lastAt) ? lastAt : 0, now, onboarded);
    // lastAt stays on the counted open. Refreshing inside the quiet gap must not slide that window.
    if (sessions !== (Number.isFinite(prev) ? prev : 0)) {
      await AsyncStorage.multiSet([
        [SESSIONS_KEY, String(sessions)],
        [SESSION_AT_KEY, String(now)],
      ]);
      emit();
    }
  } catch {
    /* the card can wait until the next visit */
  }
}

const seenMem = new Set<string>();

/** Counts a reading the first time this install sees its id. Cached repeats do not count again. */
export async function noteFeedbackReading(id: string): Promise<void> {
  if (!countsAsReading(id) || seenMem.has(id)) return;
  seenMem.add(id);
  try {
    const raw = await AsyncStorage.getItem(SEEN_KEY);
    let ids: string[] = [];
    try {
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) ids = parsed.filter((x) => typeof x === 'string');
    } catch {
      ids = [];
    }
    if (ids.includes(id)) return;
    const countRaw = await AsyncStorage.getItem(READINGS_KEY);
    const count = Number(countRaw ?? '0');
    const readings = (Number.isFinite(count) && count > 0 ? count : 0) + 1;
    await AsyncStorage.multiSet([
      [SEEN_KEY, JSON.stringify([...ids, id].slice(-80))],
      [READINGS_KEY, String(readings)],
    ]);
    emit();
  } catch {
    seenMem.delete(id);
  }
}

export async function readFeedbackGate(): Promise<FeedbackGateState> {
  try {
    const rows = await AsyncStorage.multiGet([SESSIONS_KEY, READINGS_KEY, HIDDEN_KEY]);
    const sessions = Number(rows[0]?.[1] ?? '0');
    const readings = Number(rows[1]?.[1] ?? '0');
    const hidden = Number(rows[2]?.[1] ?? '');
    return {
      sessions: Number.isFinite(sessions) && sessions > 0 ? sessions : 0,
      readings: Number.isFinite(readings) && readings > 0 ? readings : 0,
      hiddenUntil: Number.isFinite(hidden) && hidden > 0 ? hidden : null,
    };
  } catch {
    return { sessions: 0, readings: 0, hiddenUntil: null };
  }
}

/** Hide the card for 30 days after a dismiss or a successful submit. */
export async function snoozeFeedback(): Promise<void> {
  try {
    await AsyncStorage.setItem(HIDDEN_KEY, String(Date.now() + FEEDBACK_COOLDOWN_MS));
    emit();
  } catch {
    /* a failed write just means the card may appear again sooner */
  }
}

/** Insert-only. Returns false when the row was not stored; never throws. */
export async function submitFeedback(payload: FeedbackPayload): Promise<boolean> {
  try {
    const userId = await ensureUser();
    const { error } = await supabase.from('app_feedback').insert({
      user_id: userId,
      market: market.id,
      answers: payload.answers,
      rating: payload.rating,
      email: payload.email,
      consent: payload.consent,
    });
    return !error;
  } catch {
    return false;
  }
}
