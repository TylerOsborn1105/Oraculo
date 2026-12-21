/**
 * A shared day counts only when both people have drawn on that calendar date.
 * The streak stays alive through today and yesterday, the same way a personal streak does.
 * Once the pair is on a 2+ day streak, one missed calendar day is forgiven per rolling 7-day window.
 * Pure: the edge function passes dates already computed in the market's time zone.
 */

import { saveAvailable, shiftDate } from './streakSave.ts';

export type SharedInput = {
  meToday: boolean;
  partnerToday: boolean;
  storedStreak: number;
  /** YYYY-MM-DD of the last day both drew, or null. */
  lastDate: string | null;
  today: string;
  yesterday: string;
  /** YYYY-MM-DD two days ago. Defaults from yesterday when omitted. */
  dayBefore?: string;
  /** Last day a shared save was used, or null. */
  lastSave?: string | null;
};

export type SharedSnap = {
  streak: number;
  lastDate: string | null;
  /** True only when both drew today and this day was not counted yet. */
  write: boolean;
  meToday: boolean;
  partnerToday: boolean;
  nudge: boolean;
  waiting: boolean;
  both: boolean;
  broken: boolean;
  saved: boolean;
  saveAvailable: boolean;
  savePending: boolean;
};

export function nextShared(i: SharedInput): SharedSnap {
  const dayBefore = i.dayBefore ?? shiftDate(i.yesterday, -1);
  const available = saveAvailable(i.lastSave, i.today);
  const stored = Math.max(0, i.storedStreak ?? 0);
  const consecutive = i.lastDate === i.today || i.lastDate === i.yesterday;
  const graceHold = i.lastDate === dayBefore && stored >= 2 && available;
  const priorAlive = consecutive || graceHold;
  let streak = priorAlive ? stored : 0;
  let lastDate = priorAlive ? i.lastDate : null;
  let write = false;
  let saved = false;

  if (i.meToday && i.partnerToday && lastDate !== i.today) {
    if (lastDate === i.yesterday) {
      streak = streak + 1;
    } else if (lastDate === dayBefore && stored >= 2 && available) {
      streak = stored + 1;
      saved = true;
    } else {
      streak = 1;
    }
    lastDate = i.today;
    write = true;
  }

  const showing = lastDate === i.today || lastDate === i.yesterday || (lastDate === dayBefore && streak >= 2 && available)
    ? streak
    : 0;
  const restarted = i.meToday && i.partnerToday;
  const savePending = !write && lastDate === dayBefore && showing >= 2 && available;
  return {
    streak: showing,
    lastDate,
    write,
    meToday: i.meToday,
    partnerToday: i.partnerToday,
    nudge: i.partnerToday && !i.meToday,
    waiting: i.meToday && !i.partnerToday,
    both: i.meToday && i.partnerToday,
    broken: stored > 0 && !priorAlive && !restarted,
    saved,
    saveAvailable: saved ? false : available,
    savePending,
  };
}
