export const YEAR_CARD_ID = 'carta2027';
export const YEAR_CARD_CACHE_KEY = 'year_card_2027_v1';

/** Brazil keeps /carta-2027. Mexico's public path is Spanish; the Portuguese path still opens the same screen. */
export function yearCardPath(marketId: string): '/carta-2027' | '/carta-de-2027' {
  return marketId === 'es-MX' ? '/carta-de-2027' : '/carta-2027';
}

/** Home-card line for the free 2027 card. "Ano que vem" is only true before 2027. */
export function yearCardBody(marketId: string, now = new Date()): string {
  const year = now.getFullYear();
  if (marketId === 'es-MX') {
    if (year < 2027) return 'Una carta solo tuya para el año que viene. Doña Lupe te la echa ahorita, corazón.';
    if (year === 2027) return 'Una carta solo tuya para este año. Doña Lupe te la echa ahorita, corazón.';
    return 'Una carta solo tuya para 2027. Doña Lupe te la echa ahorita, corazón.';
  }
  if (year < 2027) return 'Uma carta só sua para o ano que vem. A Dona Cida tira agora, meu bem.';
  if (year === 2027) return 'Uma carta só sua para este ano. A Dona Cida tira agora, meu bem.';
  return 'Uma carta só sua para 2027. A Dona Cida tira agora, meu bem.';
}
