/** Client copy of the second-question unlock. The server is the source of truth. */

export function calendarDateInTz(iso: string | Date, timeZone: string): string {
  const at = typeof iso === 'string' ? new Date(iso) : iso;
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
      Number.isNaN(at.getTime()) ? new Date() : at,
    );
  } catch {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }
}

export function isDay2OrLater(createdAt: string | null | undefined, today: string, timeZone: string): boolean {
  if (!createdAt) return false;
  return calendarDateInTz(createdAt, timeZone) < today;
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

export function freeQuestionLimit(base: number, unlocked: boolean): number {
  const floor = Math.max(0, Math.floor(base) || 0);
  return unlocked ? floor + 1 : floor;
}

export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T12:00:00Z`);
  const b = Date.parse(`${to}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

export const MARKET_TZ: Record<string, string> = {
  'pt-BR': 'America/Sao_Paulo',
  'es-MX': 'America/Mexico_City',
  'es-US': 'America/Chicago',
};
