import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthClient } from '@supabase/auth-js';
import { FunctionsClient, type FunctionInvokeOptions } from '@supabase/functions-js';
import { PostgrestClient } from '@supabase/postgrest-js';
import { Platform } from 'react-native';

import { SUPABASE_KEY, SUPABASE_URL } from './config';

// Auth + PostgREST + Functions only. The full supabase-js client also bundles
// Realtime and Storage, which this app never calls, and opens a realtime socket.
const base = SUPABASE_URL.replace(/\/$/, '') + '/';
const storageKey = `sb-${new URL(base).hostname.split('.')[0]}-auth-token`;
const publishableAsBearer = !(SUPABASE_KEY.startsWith('sb_publishable_') || SUPABASE_KEY.startsWith('sb_secret_'));

const auth = new AuthClient({
  url: new URL('auth/v1', base).href,
  storageKey,
  storage: AsyncStorage,
  autoRefreshToken: true,
  persistSession: true,
  detectSessionInUrl: false,
  flowType: 'implicit',
  headers: { Authorization: `Bearer ${SUPABASE_KEY}`, apikey: SUPABASE_KEY },
});

function fetchWithAuth(omitKeyAsBearer: boolean): typeof fetch {
  return async (input, init) => {
    const { data } = await auth.getSession();
    const token = data.session?.access_token;
    const headers = new Headers(init?.headers);
    if (!headers.has('apikey')) headers.set('apikey', SUPABASE_KEY);
    if (!headers.has('Authorization')) {
      const bearer = token ?? (omitKeyAsBearer && !publishableAsBearer ? null : SUPABASE_KEY);
      if (bearer) headers.set('Authorization', `Bearer ${bearer}`);
    }
    return fetch(input, { ...init, headers });
  };
}

const rest = new PostgrestClient(new URL('rest/v1', base).href, {
  headers: { apikey: SUPABASE_KEY },
  schema: 'public',
  fetch: fetchWithAuth(false),
});

export const supabase = {
  auth,
  from(relation: string) {
    return rest.from(relation);
  },
  /** Postgres function, called as the signed-in user so auth.uid() inside it is theirs. */
  rpc(fn: string, args: Record<string, unknown> = {}) {
    return rest.rpc(fn, args);
  },
  functions: {
    invoke(name: string, options?: FunctionInvokeOptions) {
      return new FunctionsClient(new URL('functions/v1', base).href, {
        headers: { apikey: SUPABASE_KEY },
        customFetch: fetchWithAuth(true),
      }).invoke(name, options);
    },
  },
};

/** Access token for a raw fetch (SSE). Falls back to the publishable key the same way FunctionsClient does. */
export async function getAccessToken(): Promise<string> {
  const { data } = await auth.getSession();
  return data.session?.access_token ?? SUPABASE_KEY;
}

/** Every install gets an anonymous account — no sign-up screen, no email. */
let pending: Promise<string> | null = null;

// Crawlers (Stripebot, link checkers, headless browsers) used to get an account just by loading the page, which
// padded the user numbers. A browser that looks automated gets no account until it actually taps or types.
// ("Cubot" is a phone brand, not a bot.)
const BOT_UA = /bot\b|bot\/|crawl|spider|slurp|headless|lighthouse|phantom|puppeteer|playwright|selenium|python|curl|wget|scrapy|httpclient|facebookexternalhit|preview|inspectiontool|compatible;/i;
export const looksLikeBot =
  Platform.OS === 'web' && typeof navigator !== 'undefined' &&
  (navigator.webdriver === true || BOT_UA.test((navigator.userAgent ?? '').replace(/cubot/gi, '')));
let interacted = !looksLikeBot;
if (!interacted && typeof window !== 'undefined') {
  const mark = () => { interacted = true; };
  for (const e of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(e, mark, { capture: true, passive: true });
}

let cachedUser: string | null = null;

/** Drop the in-memory user after the account is deleted, so the next visit signs in fresh. */
export function clearCachedUser() {
  cachedUser = null;
}

/** Signs in anonymously once; concurrent callers share the same attempt (no duplicate users). */
export function ensureUser(): Promise<string> {
  if (cachedUser) return Promise.resolve(cachedUser);
  if (!pending) {
    pending = (async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session?.user) return data.session.user.id;
      if (!interacted) throw new Error('no account for automated visits until they interact');
      const { data: signed, error } = await supabase.auth.signInAnonymously();
      if (error || !signed.user) throw error ?? new Error('anon sign-in failed');
      return signed.user.id;
    })().then((id) => {
      cachedUser = id;
      return id;
    }).finally(() => {
      pending = null;
    });
  }
  return pending;
}
