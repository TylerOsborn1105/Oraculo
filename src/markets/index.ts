import { getLocales } from 'expo-localization';
import esMX from './es-MX';
import ptBR from './pt-BR';
import type { Market, MarketId } from './types';

export type { Focus, Market, MarketId, PartOfDay, Relationship, Special } from './types';

/** Register markets here. LAUNCH_MARKETS controls which ones users can actually get. */
const MARKETS: Record<MarketId, Market> = { 'pt-BR': ptBR, 'es-MX': esMX };
const LAUNCH_MARKETS: MarketId[] = ['pt-BR'];
const DEFAULT_MARKET: MarketId = 'pt-BR';

const BY_LANGUAGE: Record<string, MarketId> = { pt: 'pt-BR', es: 'es-MX' };

function detect(): MarketId {
  // Dev override: EXPO_PUBLIC_FORCE_MARKET=es-MX npx expo start
  const forced = process.env.EXPO_PUBLIC_FORCE_MARKET as MarketId | undefined;
  if (forced && MARKETS[forced]) return forced;
  const lang = getLocales()[0]?.languageCode ?? '';
  const id = BY_LANGUAGE[lang];
  return id && LAUNCH_MARKETS.includes(id) ? id : DEFAULT_MARKET;
}

export const market: Market = MARKETS[detect()];
