import { market } from '@/markets';
import type { DeckId, DrawnCard } from '@/decks';
import { ensureUser, supabase } from './supabase';

export type Reading = {
  id: string;
  cards: DrawnCard[];
  positions: string[];
  text: string;
  freeLeft?: number | null;
};

export type ApiErrorCode = 'limit' | 'not_purchased' | 'too_short' | 'fair_use' | 'network' | 'generic';

export class ApiError extends Error {
  constructor(public code: ApiErrorCode) {
    super(code);
  }
}

type Body =
  | { kind: 'daily' }
  | { kind: 'ask'; deck: DeckId; question: string }
  | { kind: 'special'; specialId: string; question?: string };

export async function requestReading(body: Body): Promise<Reading> {
  await ensureUser();
  const { data, error } = await supabase.functions.invoke('reading', { body: { ...body, market: market.id } });
  if (error) {
    // FunctionsHttpError carries the response; read our { error } code from it.
    const ctx = (error as { context?: Response }).context;
    let code: ApiErrorCode = 'generic';
    if (ctx && typeof ctx.json === 'function') {
      try {
        const payload = await ctx.json();
        if (payload?.error) code = payload.error;
      } catch {
        /* not JSON */
      }
    } else {
      code = 'network';
    }
    throw new ApiError(code);
  }
  return data as Reading;
}

/** Deletes the anonymous account server-side, then signs out so a fresh one is created next time. */
export async function deleteMyData(): Promise<boolean> {
  await ensureUser();
  const { error } = await supabase.functions.invoke('delete-me', { body: {} });
  if (error) return false;
  await supabase.auth.signOut().catch(() => {});
  return true;
}

export async function saveRemoteProfile(p: { first_name?: string; birth_date?: string; focus?: string; relationship?: string }) {
  try {
    await ensureUser();
    await supabase.functions.invoke('reading', { body: { kind: 'profile', market: market.id, profile: p } });
  } catch {
    /* personalisation is best-effort */
  }
}
