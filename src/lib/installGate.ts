import AsyncStorage from '@react-native-async-storage/async-storage';
import { ARCANA_CACHE_KEY } from './arcana';
import { FIRST_DRAW_BADGE_KEY } from './firstDraw';

/** Same keys the rest of the app already writes after a reading, a daily card, or history. */
const FEEDBACK_READINGS_KEY = 'feedback_readings_v1';
const FEEDBACK_IDS_KEY = 'feedback_reading_ids_v1';
const RITUAL_CACHE_KEY = 'ritual_cache_v1';
const ONBOARDING_DRAFT_KEY = 'onboarding_draft_v1';
export const INSTALL_DISMISS_KEY = 'install_dismissed_at';
export const INSTALL_DISMISS_DAYS = 3;

function parseJson(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function positiveNumber(raw: unknown): boolean {
  const n = typeof raw === 'number' ? raw : Number(raw ?? '');
  return Number.isFinite(n) && n > 0;
}

/**
 * True once this install has finished at least one reading.
 * Checks every local record we already keep, so a returning visitor still counts
 * offline, and a brand-new visitor stays quiet until the first card is done.
 * Empty, malformed, or unavailable storage never throws.
 */
export async function hasCompletedReading(): Promise<boolean> {
  try {
    const rows = await AsyncStorage.multiGet([
      FEEDBACK_READINGS_KEY,
      FEEDBACK_IDS_KEY,
      FIRST_DRAW_BADGE_KEY,
      RITUAL_CACHE_KEY,
      ARCANA_CACHE_KEY,
      ONBOARDING_DRAFT_KEY,
    ]);
    const map = Object.fromEntries(rows) as Record<string, string | null>;

    if (positiveNumber(map[FEEDBACK_READINGS_KEY])) return true;

    const ids = parseJson(map[FEEDBACK_IDS_KEY]);
    if (Array.isArray(ids) && ids.some((id) => typeof id === 'string' && id.length > 0)) return true;

    if (map[FIRST_DRAW_BADGE_KEY] === '1') return true;

    const cached = parseJson(map[RITUAL_CACHE_KEY]) as { ritual?: { doneToday?: unknown; streak?: unknown; best?: unknown } } | null;
    const ritual = cached && typeof cached === 'object' ? cached.ritual : null;
    if (ritual && typeof ritual === 'object') {
      if (ritual.doneToday === true || positiveNumber(ritual.streak) || positiveNumber(ritual.best)) return true;
    }

    const arcana = parseJson(map[ARCANA_CACHE_KEY]);
    if (Array.isArray(arcana) && arcana.some((k) => typeof k === 'string' && k.length > 0)) return true;

    const draft = parseJson(map[ONBOARDING_DRAFT_KEY]) as { dailyDone?: unknown; reading?: { text?: unknown } } | null;
    if (draft && typeof draft === 'object') {
      if (draft.dailyDone === true) return true;
      if (draft.reading && typeof draft.reading === 'object' && typeof draft.reading.text === 'string' && draft.reading.text.length > 0) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

/** 3-day snooze after "Agora não" / "Ahora no". Bad timestamps count as not dismissed. */
export async function installSnoozed(days = INSTALL_DISMISS_DAYS): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(INSTALL_DISMISS_KEY);
    const at = Number(raw);
    return Number.isFinite(at) && at > 0 && Date.now() - at < days * 86400000;
  } catch {
    return false;
  }
}

export async function snoozeInstall(): Promise<void> {
  await AsyncStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now())).catch(() => {});
}
