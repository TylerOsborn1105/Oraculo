/** The 22 Major Arcana, in journey order. Keys match the deck (`major_00` … `major_21`). */

export const ARCANA_COUNT = 22;
export const ARCANA_CACHE_KEY = 'arcana_found_v1';

export function isMajorKey(key: string): boolean {
  const m = /^major_(\d{2})$/.exec(key);
  if (!m) return false;
  const n = Number(m[1]);
  return n >= 0 && n <= 21;
}

export function majorKey(index: number): string {
  return `major_${String(index).padStart(2, '0')}`;
}

/** Major Arcana keys present in one draw, de-duplicated, journey order. Reversals still count. */
export function majorsIn(cards: readonly { key: string }[] | null | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const card of cards ?? []) {
    if (!isMajorKey(card.key) || seen.has(card.key)) continue;
    seen.add(card.key);
    out.push(card.key);
  }
  return out.sort();
}

/** Union of keys already found and keys in a new draw. */
export function mergeMajors(found: readonly string[], cards: readonly { key: string }[] | null | undefined): string[] {
  return majorsIn([
    ...found.filter(isMajorKey).map((key) => ({ key })),
    ...(cards ?? []).filter((c) => isMajorKey(c.key)),
  ]);
}
