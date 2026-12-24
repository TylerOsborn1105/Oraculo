/** Seasonal window for the 2027 New Year reading: 1 Dec 2026 through 31 Jan 2027, local calendar. */
export function yearForecastSeasonOpen(now = new Date()): boolean {
  const y = now.getFullYear();
  const m = now.getMonth();
  if (y === 2026 && m === 11) return true;
  if (y === 2027 && m === 0) return true;
  return false;
}

export const YEAR_FORECAST_ID = 'previsao2027';
export const YEAR_FORECAST_CACHE_KEY = 'year_forecast_2027_v1';

/** Brazil keeps /previsao-2027. Mexico's public path is Spanish; the Portuguese path still opens the same screen. */
export function yearForecastPath(marketId: string): '/previsao-2027' | '/prediccion-2027' {
  return marketId.startsWith('es') ? '/prediccion-2027' : '/previsao-2027';
}

/** One or two warm sentences for the share card, never cut mid-thought. */
export function yearBlessing(text: string, fallback: string): string {
  const paras = text.split(/\n+/).map((p) => p.trim()).filter((p) => p.length > 20);
  const sentencesOf = (p: string) => (p.match(/[^.!?…]+[.!?…]+["”»]?/g) ?? [p]).map((x) => x.trim()).filter(Boolean);
  const last = paras[paras.length - 1] ?? text;
  const sentences = sentencesOf(last);
  const pick = sentences.slice(-2).join(' ').trim();
  if (pick.length >= 24 && pick.length <= 180) return pick;
  if (sentences[0] && sentences[0].length <= 180) return sentences.slice(0, 2).join(' ');
  const clipped = (pick || last || fallback).replace(/\s+/g, ' ').trim();
  if (clipped.length <= 180) return clipped || fallback;
  return `${clipped.slice(0, 177).replace(/[,.;:\s]+$/, '')}…`;
}
