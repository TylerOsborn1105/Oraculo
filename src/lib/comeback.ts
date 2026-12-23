function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T12:00:00Z`);
  const b = Date.parse(`${to}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

export const LAST_OPEN_KEY = 'last_open_day_v1';

export type ComebackKind = 'day2_question' | 'year_card' | 'second_question' | 'fresh_card';

/** In-app welcome-back: 2+ calendar days since the last open. */
export function comebackKind(opts: {
  daysAway: number;
  secondUnlocked: boolean;
  secondUsed: boolean;
  yearCardDrawn: boolean;
  freeLeft: number;
}): ComebackKind | null {
  if (opts.daysAway < 2) return null;
  if (opts.daysAway === 2 && opts.secondUnlocked && !opts.secondUsed && opts.freeLeft > 0) return 'day2_question';
  if (!opts.yearCardDrawn) return 'year_card';
  if (opts.secondUnlocked && !opts.secondUsed && opts.freeLeft > 0) return 'second_question';
  return 'fresh_card';
}

export function daysAwayFrom(lastOpenDay: string | null, today: string): number {
  if (!lastOpenDay) return 0;
  return Math.max(0, daysBetween(lastOpenDay, today));
}
