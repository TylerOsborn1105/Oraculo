// Second free personal question: Day 1 stays at the base free limit.
// Day 2+ (later calendar day than signup, in the market time zone) or a
// recorded home-screen install raises the limit by one. Invite and streak
// bonuses stay on bonus_questions and are never folded into this extra slot.

export function calendarDateInTz(iso: string | Date, timeZone: string): string {
  const at = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(at.getTime())) {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
  } catch {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
  }
}

export function todayInTz(timeZone: string, now = new Date()): string {
  return calendarDateInTz(now, timeZone);
}

/** True when `today` is a later calendar day than signup in `timeZone`. */
export function isDay2OrLater(createdAt: string | null | undefined, today: string, timeZone: string): boolean {
  if (!createdAt) return false;
  const signup = calendarDateInTz(createdAt, timeZone);
  return !!signup && today > signup;
}

export function secondQuestionUnlocked(opts: {
  createdAt?: string | null;
  pwaInstalledAt?: string | null;
  today: string;
  timeZone: string;
}): boolean {
  if (opts.pwaInstalledAt) return true;
  return isDay2OrLater(opts.createdAt, opts.today, opts.timeZone);
}

/** Day-1 base (usually 1) plus the one-time second question once it has unlocked. */
export function freeQuestionLimit(base: number, unlocked: boolean): number {
  const floor = Math.max(0, Math.floor(base) || 0);
  return unlocked ? floor + 1 : floor;
}

export function freeLeftOf(used: number, bonus: number, limit: number): number {
  return Math.max(0, limit - Math.max(0, used)) + Math.max(0, bonus);
}

export type SecondQuestionState = {
  unlocked: boolean;
  waiting: 'tomorrow' | 'install' | null;
  used: boolean;
};

export function secondQuestionState(opts: {
  createdAt?: string | null;
  pwaInstalledAt?: string | null;
  today: string;
  timeZone: string;
  freeUsed: number;
  baseLimit: number;
}): SecondQuestionState {
  const unlocked = secondQuestionUnlocked(opts);
  const used = opts.freeUsed >= freeQuestionLimit(opts.baseLimit, true);
  if (unlocked) return { unlocked: true, waiting: null, used };
  return { unlocked: false, waiting: 'tomorrow', used: false };
}

/** Whole calendar days between two YYYY-MM-DD dates. */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T12:00:00Z`);
  const b = Date.parse(`${to}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}
