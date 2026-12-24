export const YEAR_CARD_ID = 'carta2027';
export const YEAR_CARD_CACHE_KEY = 'year_card_2027_v1';

/** Brazil keeps /carta-2027. Mexico's public path is Spanish; the Portuguese path still opens the same screen. */
export function yearCardPath(marketId: string): '/carta-2027' | '/carta-de-2027' {
  return marketId.startsWith('es') ? '/carta-de-2027' : '/carta-2027';
}
