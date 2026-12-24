// Visitor country for Doña Lupe. US visitors get USD prices, the 988 line, and US legal copy.
// Detection uses /api/geo (Vercel x-vercel-ip-country). Anything missing or unclear stays Mexico.
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { market } from '@/markets';

let cached: string | null | undefined;
let inflight: Promise<string | null> | null = null;

function iso2(raw: string | null | undefined): string | null {
  const c = (raw ?? '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) && c !== 'XX' ? c : null;
}

async function loadCountry(): Promise<string | null> {
  const forced = iso2(process.env.EXPO_PUBLIC_FORCE_COUNTRY);
  if (forced) return forced;
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    const q = iso2(new URLSearchParams(window.location.search).get('geo'));
    if (q) return q;
  }
  try {
    const res = await fetch('/api/geo', { cache: 'no-store' });
    if (!res.ok) return null;
    const body = await res.json() as { country?: string | null };
    return iso2(body.country ?? null);
  } catch {
    return null;
  }
}

export function prefetchVisitorCountry(): Promise<string | null> {
  if (cached !== undefined) return Promise.resolve(cached);
  inflight ??= loadCountry().then((c) => {
    cached = c;
    return c;
  });
  return inflight;
}

export function visitorCountrySync(): string | null {
  return cached ?? null;
}

/** True only for a detected US visitor on Doña Lupe. Brazil never switches. */
export function isUsVisitor(): boolean {
  return market.id === 'es-MX' && visitorCountrySync() === 'US';
}

export function useUsVisitor(): boolean {
  const [us, setUs] = useState(isUsVisitor());
  useEffect(() => {
    let cancel = false;
    prefetchVisitorCountry().then(() => {
      if (!cancel) setUs(isUsVisitor());
    });
    return () => { cancel = true; };
  }, []);
  return us;
}
