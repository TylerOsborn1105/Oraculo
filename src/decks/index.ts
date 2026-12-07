import { CIGANO, TAROT } from './generated';
import type { CardDef, DeckId } from './types';

export * from './types';

const BY_KEY: Record<string, CardDef> = Object.fromEntries(
  [...TAROT, ...CIGANO].map((c) => [c.key, c]),
);

export const DECKS: Record<DeckId, CardDef[]> = { tarot: TAROT, cigano: CIGANO };

export function cardByKey(key: string): CardDef | undefined {
  return BY_KEY[key];
}
