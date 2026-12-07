import type { DeckId } from '@/decks';

/**
 * Everything that changes between countries lives in a Market pack.
 * To launch a new country: copy src/markets/pt-BR, translate it, register it in
 * src/markets/index.ts, and add the matching server entry in
 * supabase/functions/_shared/markets.ts. No screen code changes.
 */
export type MarketId = 'pt-BR' | 'es-MX';

export type Special = {
  id: string;
  /** Google Play in-app product id (consumable). Same id can be reused across markets. */
  productId: string;
  deck: DeckId;
  cards: number;
  emoji: string;
  title: string;
  blurb: string;
  positions: string[];
};

export type Market = {
  id: MarketId;
  persona: {
    name: string;
    title: string;
    emoji: string;
    greeting: (partOfDay: 'morning' | 'afternoon' | 'night') => string;
  };
  deckNames: Record<string, string>;
  deckLabels: Record<DeckId, string>;
  positions: Record<DeckId, string[]>;
  specials: Special[];
  links: { privacy: string; terms: string; storeUrl: string };
  strings: {
    ageGate: { title: string; body: string; confirm: string; deny: string; denied: string };
    home: {
      dailyTitle: string;
      dailyCta: string;
      dailyRevealHint: string;
      askTitle: string;
      askBody: string;
      askCta: string;
      specialsTitle: string;
      premiumBadge: string;
    };
    ask: {
      title: string;
      chooseDeck: string;
      placeholder: string;
      submit: string;
      drawing: string;
      freeLeft: (n: number) => string;
      unlimited: string;
      tooShort: string;
    };
    reading: { yourCards: string; reversed: string; share: string; again: string; shareFooter: string };
    specials: { buy: string; included: string; owned: string };
    paywall: {
      title: string;
      subtitle: string;
      bullets: string[];
      monthly: string;
      yearly: string;
      bestValue: string;
      restore: string;
      restored: string;
      nothingToRestore: string;
      legal: string;
      close: string;
      unavailable: string;
    };
    settings: {
      title: string;
      disclaimerTitle: string;
      disclaimer: string;
      privacy: string;
      terms: string;
      restore: string;
      version: string;
      deleteData: string;
      deleteConfirm: string;
      deleted: string;
    };
    errors: { network: string; generic: string; limit: string };
  };
};
