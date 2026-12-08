import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

import { SUPABASE_KEY, SUPABASE_URL } from './config';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

/** Every install gets an anonymous account — no sign-up screen, no email. */
let pending: Promise<string> | null = null;

/** Signs in anonymously once; concurrent callers share the same attempt (no duplicate users). */
export function ensureUser(): Promise<string> {
  if (!pending) {
    pending = (async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session?.user) return data.session.user.id;
      const { data: signed, error } = await supabase.auth.signInAnonymously();
      if (error || !signed.user) throw error ?? new Error('anon sign-in failed');
      return signed.user.id;
    })().finally(() => {
      pending = null;
    });
  }
  return pending;
}
