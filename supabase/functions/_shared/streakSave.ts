/**
 * Personal daily streak with a 1-day save.
 * Once the streak is 2+, one missed calendar day is forgiven per rolling 7-day window.
 * Dates are YYYY-MM-DD in the market's local calendar.
 */

export function shiftDate(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T12:00:00Z`);
  const b = Date.parse(`${to}T12:00:00Z`);
  return Math.round((b - a) / 86400000);
}

/** A save used on day D is available again on day D+7. */
export function saveAvailable(lastSave: string | null | undefined, today: string): boolean {
  if (!lastSave) return true;
  return daysBetween(lastSave, today) >= 7;
}

export type LiveStreak = {
  streak: number;
  saveAvailable: boolean;
  /** True when yesterday was missed and today's draw can still keep the streak. */
  savePending: boolean;
};

export function livePersonalStreak(opts: {
  dailyDate: string | null | undefined;
  streak: number;
  today: string;
  lastSave?: string | null;
}): LiveStreak {
  const available = saveAvailable(opts.lastSave, opts.today);
  const stored = Math.max(0, opts.streak ?? 0);
  if (!opts.dailyDate) return { streak: 0, saveAvailable: available, savePending: false };
  const gap = daysBetween(opts.dailyDate, opts.today);
  if (gap <= 1) return { streak: stored, saveAvailable: available, savePending: false };
  if (gap === 2 && stored >= 2 && available) {
    return { streak: stored, saveAvailable: available, savePending: true };
  }
  return { streak: 0, saveAvailable: available, savePending: false };
}

export type DrawStreak = {
  streak: number;
  usedSave: boolean;
  saveOn: string | null;
};

/** Apply today's draw to the stored streak. Same-day repeats keep the stored count. */
export function applyPersonalDraw(opts: {
  prevDate: string | null | undefined;
  prevStreak: number;
  today: string;
  lastSave?: string | null;
}): DrawStreak {
  const prev = Math.max(0, opts.prevStreak ?? 0);
  const lastSave = opts.lastSave ?? null;
  if (!opts.prevDate) return { streak: 1, usedSave: false, saveOn: lastSave };
  const gap = daysBetween(opts.prevDate, opts.today);
  if (gap <= 0) return { streak: prev || 1, usedSave: false, saveOn: lastSave };
  if (gap === 1) return { streak: prev + 1, usedSave: false, saveOn: lastSave };
  if (gap === 2 && prev >= 2 && saveAvailable(lastSave, opts.today)) {
    return { streak: prev + 1, usedSave: true, saveOn: opts.today };
  }
  return { streak: 1, usedSave: false, saveOn: lastSave };
}

export function giftForDay(day: number): 'question' | 'special' | null {
  if (day === 3 || day === 14 || day === 21) return 'question';
  if (day === 7 || (day >= 30 && day % 30 === 0)) return 'special';
  return null;
}

export function nextGiftAfter(day: number): { in: number; kind: 'question' | 'special' } | null {
  for (let d = day + 1; d <= day + 31; d++) {
    const g = giftForDay(d);
    if (g) return { in: d - day, kind: g };
  }
  return null;
}
