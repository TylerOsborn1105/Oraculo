import type { MarketId } from './types';

// donalupe.app serves Mexico (es-MX) and Spanish speakers in the US (es-US). The device's time zone decides,
// so creators in both countries share the same kind of link. ?pais=us or ?pais=mx overrides it and is remembered.
const KEY = 'lupe_market_v1';

const US_ZONES = new Set([
  'America/New_York', 'America/Detroit', 'America/Chicago', 'America/Menominee', 'America/Denver', 'America/Boise',
  'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'America/Juneau', 'America/Sitka', 'America/Metlakatla',
  'America/Yakutat', 'America/Nome', 'America/Adak', 'Pacific/Honolulu', 'America/Puerto_Rico',
  'America/Louisville', 'America/Indianapolis', 'America/Fort_Wayne',
]);

export function isUsTimeZone(tz: string): boolean {
  return US_ZONES.has(tz) || /^(US|America\/(Indiana|Kentucky|North_Dakota))\//.test(tz);
}

/** The first answer is kept, so prices and the daily reset do not change when someone travels. */
export function lupeMarket(): MarketId {
  if (typeof window === 'undefined' || !window.location) return 'es-MX';
  const asked = new URLSearchParams(window.location.search ?? '').get('pais')?.toLowerCase();
  let id: MarketId | null = asked === 'us' ? 'es-US' : asked === 'mx' ? 'es-MX' : null;
  try {
    const saved = window.localStorage.getItem(KEY);
    if (!id && (saved === 'es-US' || saved === 'es-MX')) return saved;
    id ??= isUsTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone ?? '') ? 'es-US' : 'es-MX';
    window.localStorage.setItem(KEY, id);
  } catch {
    /* storage blocked: decide again next time */
  }
  return id ?? 'es-MX';
}
