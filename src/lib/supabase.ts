import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { SUPABASE_KEY, SUPABASE_URL } from './config';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

/** Every install gets an anonymous account — no sign-up screen, no email. */
let pending: Promise<string> | null = null;

// Crawlers (Stripebot, link checkers, headless browsers) used to get an account just by loading the page, which
// padded the user numbers. A browser that looks automated gets no account until it actually taps or types.
// ("Cubot" is a phone brand, not a bot.)
const BOT_UA = /bot\b|bot\/|crawl|spider|slurp|headless|lighthouse|phantom|puppeteer|playwright|selenium|python|curl|wget|scrapy|httpclient|facebookexternalhit|preview/i;
export const looksLikeBot =
  Platform.OS === 'web' && typeof navigator !== 'undefined' &&
  (navigator.webdriver === true || BOT_UA.test((navigator.userAgent ?? '').replace(/cubot/gi, '')));
let interacted = !looksLikeBot;
if (!interacted && typeof window !== 'undefined') {
  const mark = () => { interacted = true; };
  for (const e of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(e, mark, { capture: true, passive: true });
}

/** Signs in anonymously once; concurrent callers share the same attempt (no duplicate users). */
export function ensureUser(): Promise<string> {
  if (!pending) {
    pending = (async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session?.user) return data.session.user.id;
      if (!interacted) throw new Error('no account for automated visits until they interact');
      const { data: signed, error } = await supabase.auth.signInAnonymously();
      if (error || !signed.user) throw error ?? new Error('anon sign-in failed');
      return signed.user.id;
    })().finally(() => {
      pending = null;
    });
  }
  return pending;
}
