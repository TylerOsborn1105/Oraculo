/**
 * A shared day counts only when both people have drawn on that calendar date.
 * The streak stays alive through today and yesterday, the same way a personal streak does.
 * Pure: the edge function passes dates already computed in the market's time zone.
 */

export type SharedInput = {
  meToday: boolean;
  partnerToday: boolean;
  storedStreak: number;
  /** YYYY-MM-DD of the last day both drew, or null. */
  lastDate: string | null;
  today: string;
  yesterday: string;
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
};

export function nextShared(i: SharedInput): SharedSnap {
  const priorAlive = i.lastDate === i.today || i.lastDate === i.yesterday;
  let streak = priorAlive ? i.storedStreak : 0;
  let lastDate = priorAlive ? i.lastDate : null;
  let write = false;

  if (i.meToday && i.partnerToday && lastDate !== i.today) {
    streak = lastDate === i.yesterday ? streak + 1 : 1;
    lastDate = i.today;
    write = true;
  }

  const showing = lastDate === i.today || lastDate === i.yesterday ? streak : 0;
  const restarted = i.meToday && i.partnerToday;
  return {
    streak: showing,
    lastDate,
    write,
    meToday: i.meToday,
    partnerToday: i.partnerToday,
    nudge: i.partnerToday && !i.meToday,
    waiting: i.meToday && !i.partnerToday,
    both: i.meToday && i.partnerToday,
    broken: i.storedStreak > 0 && !priorAlive && !restarted,
  };
}
