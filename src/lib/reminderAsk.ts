/** A dismissal lasts the rest of the local calendar day. The next day can ask again. */
export function localDayKey(at = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

export function askedToday(stored: string | null, today = localDayKey()): boolean {
  if (!stored) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(stored)) return stored === today;
  const n = Number(stored);
  if (!Number.isFinite(n)) return false;
  return localDayKey(new Date(n)) === today;
}
