import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { market } from '@/markets';
import { ensureUser, supabase } from './supabase';

// First-party funnel events (Supabase `events` table). No third-party SDKs, no cookies.
const REF_KEY = 'ref_v1';
const FIRST_KEY = 'first_open_v1';
let ref: string | null = null;

/** Reads a creator code from the link (?c=maria) and keeps the first one ever seen. */
export async function captureRef() {
  const stored = await AsyncStorage.getItem(REF_KEY).catch(() => null);
  let fromUrl: string | null = null;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const c = new URLSearchParams(window.location.search).get('c');
    if (c && /^[a-z0-9_-]{2,30}$/i.test(c)) fromUrl = c.toLowerCase();
  }
  ref = stored ?? fromUrl;
  if (!stored && fromUrl) await AsyncStorage.setItem(REF_KEY, fromUrl).catch(() => {});
  if (!(await AsyncStorage.getItem(FIRST_KEY).catch(() => null))) {
    await AsyncStorage.setItem(FIRST_KEY, '1').catch(() => {});
    const referrer = Platform.OS === 'web' && typeof document !== 'undefined' && document.referrer
      ? new URL(document.referrer).hostname : undefined;
    track('first_open', { platform: Platform.OS, referrer });
  }
}

/** Fire-and-forget. Never throws, never blocks the UI. */
export function track(name: string, props: Record<string, unknown> = {}) {
  (async () => {
    try {
      const userId = await ensureUser();
      await supabase.from('events').insert({ user_id: userId, name, props, ref, market: market.id });
    } catch {
      /* analytics must never break the app */
    }
  })();
}
