export type DeckId = 'tarot' | 'cigano';

export type CardDef = {
  /** Stable id shared by app, server and market packs (e.g. "major_00", "cigano_24"). */
  key: string;
  /** Canonical English name — what the AI reads. */
  en: string;
  /** Bundled image (result of require()). */
  image: number;
};

/** A card as returned by the server for a reading. */
export type DrawnCard = { key: string; reversed: boolean };
