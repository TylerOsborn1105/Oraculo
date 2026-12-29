import { getLocales } from 'expo-localization';
import esMX from './es-MX';
import ptBR from './pt-BR';
import type { Market, MarketId } from './types';

export type { Focus, GoalDeck, GoalFrequency, GoalTopic, Market, MarketId, PartOfDay, Relationship, Special } from './types';

/** Register markets here. LAUNCH_MARKETS controls which ones users can actually get. */
const MARKETS: Record<MarketId, Market> = { 'pt-BR': ptBR, 'es-MX': esMX };
const LAUNCH_MARKETS: MarketId[] = ['pt-BR'];
const DEFAULT_MARKET: MarketId = 'pt-BR';

const BY_LANGUAGE: Record<string, MarketId> = { pt: 'pt-BR', es: 'es-MX' };

/**
 * On the web the domain decides the market: one deployment, one domain per country/brand.
 * Add a line here when a new domain is pointed at the Vercel project. Unknown hosts fall back to language.
 */
const BY_HOST: Record<string, MarketId> = {
  'donacida.app': 'pt-BR',
  'www.donacida.app': 'pt-BR',
  'donacida.vercel.app': 'pt-BR',
  'donalupe.app': 'es-MX',
  'www.donalupe.app': 'es-MX',
};

function detect(): MarketId {
  // One deployment, one market. Expo inlines EXPO_PUBLIC_FORCE_MARKET at build time,
  // so the Mexico Vercel project (EXPO_PUBLIC_FORCE_MARKET=es-MX) serves Doña Lupe on any host.
  const forced = process.env.EXPO_PUBLIC_FORCE_MARKET as MarketId | undefined;
  if (forced && MARKETS[forced]) return forced;
  if (typeof window !== 'undefined' && window.location?.hostname) {
    const byHost = BY_HOST[window.location.hostname.toLowerCase()];
    if (byHost) return byHost; // a market's own domain works even before it is in LAUNCH_MARKETS (for testing)
  }
  const lang = getLocales()[0]?.languageCode ?? '';
  const id = BY_LANGUAGE[lang];
  return id && LAUNCH_MARKETS.includes(id) ? id : DEFAULT_MARKET;
}

export const market: Market = MARKETS[detect()];
