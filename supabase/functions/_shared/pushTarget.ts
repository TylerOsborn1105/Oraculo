/**
 * Who gets the 8 PM reminder, and when a shared-streak partner ping may go out.
 * Pure helpers so Node tests can cover targeting and the once-per-day pair rule.
 */

import { livePersonalStreak, nextGiftAfter, shiftDate } from './streakSave.ts';

export type EveningProfile = {
  dailyDate: string | null | undefined;
  streak: number;
  lastSave?: string | null;
};

export type EveningDecision = {
  send: boolean;
  reason: 'drew_yesterday' | 'active_streak' | 'gift_tomorrow' | null;
  liveStreak: number;
  giftTomorrow: boolean;
};

/** Cold users (no recent draw, no live streak, not one day from a gift) are skipped. */
export function eveningReminderTarget(p: EveningProfile, today: string): EveningDecision {
  const yesterday = shiftDate(today, -1);
  const live = livePersonalStreak({
    dailyDate: p.dailyDate,
    streak: p.streak ?? 0,
    today,
    lastSave: p.lastSave,
  });
  const openedToday = p.dailyDate === today;
  if (openedToday) return { send: false, reason: null, liveStreak: live.streak, giftTomorrow: false };

  const drewYesterday = p.dailyDate === yesterday;
  const next = nextGiftAfter(live.streak);
  const giftTomorrow = !!next && next.in === 1 && live.streak >= 1;
  if (drewYesterday) {
    return { send: true, reason: giftTomorrow ? 'gift_tomorrow' : 'drew_yesterday', liveStreak: live.streak, giftTomorrow };
  }
  if (live.streak >= 1) {
    return { send: true, reason: giftTomorrow ? 'gift_tomorrow' : 'active_streak', liveStreak: live.streak, giftTomorrow };
  }
  if (giftTomorrow) {
    return { send: true, reason: 'gift_tomorrow', liveStreak: live.streak, giftTomorrow };
  }
  return { send: false, reason: null, liveStreak: 0, giftTomorrow: false };
}

export type PairWaitInput = {
  meToday: boolean;
  partnerToday: boolean;
  hour: number;
  alreadySentToday: boolean;
  hasPush: boolean;
};

/** Notify the partner who has not drawn yet, at most once per local day, inside 10:00–21:00. */
export function shouldSendPairWait(i: PairWaitInput): boolean {
  if (!i.hasPush || i.alreadySentToday) return false;
  if (i.hour < 10 || i.hour > 21) return false;
  return i.partnerToday && !i.meToday;
}

export function pairWaitDedupeKey(userId: string, localDate: string): string {
  return `${userId}:pair_wait:${localDate}`;
}
