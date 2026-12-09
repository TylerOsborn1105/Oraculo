import { market } from '@/markets';
import type { DeckId, DrawnCard } from '@/decks';
import { ensureUser, supabase } from './supabase';

export type Reading = {
  id: string;
  cards: DrawnCard[];
  positions: string[];
  text: string;
  freeLeft?: number | null;
  streak?: number;
  gift?: Gift | null;
  next?: NextGift | null;
  /** The question signalled self-harm: no cards, just the persona's caring note with the support line. */
  crisis?: boolean;
};

export type Gift = 'question' | 'special';
export type NextGift = { in: number; kind: Gift };
export type Ritual = {
  streak: number; best: number; doneToday: boolean; next: NextGift | null; freeLeft: number; giftSpecials: number;
  inviteCode?: string; invitesRewarded?: number;
};
export type DiaryEntry = { id: string; cards: DrawnCard[]; text: string; created_at: string };

export type ApiErrorCode = 'limit' | 'not_purchased' | 'too_short' | 'fair_use' | 'network' | 'generic';

export class ApiError extends Error {
  constructor(public code: ApiErrorCode) {
    super(code);
  }
}

type Body =
  | { kind: 'daily' }
  | { kind: 'status' }
  | { kind: 'invited'; code: string }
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

export async function getRitual(): Promise<Ritual | null> {
  try {
    return (await requestReading({ kind: 'status' })) as unknown as Ritual;
  } catch {
    return null;
  }
}

/**
 * A reading the server already wrote for this exact question in the last 30 minutes. Used when the phone lost
 * the answer (reload, bad signal): the retry hits "limit", but she already owns this reading.
 */
export async function recoverAsk(question: string, deck: DeckId): Promise<Reading | null> {
  try {
    await ensureUser();
    const { data } = await supabase.from('readings').select('id, cards, text')
      .eq('kind', 'ask').eq('deck', deck).eq('question', question.trim().slice(0, 300))
      .gte('created_at', new Date(Date.now() - 30 * 60 * 1000).toISOString())
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (!data) return null;
    return { id: data.id, cards: data.cards, positions: market.askPositions[deck], text: data.text, freeLeft: 0 };
  } catch {
    return null;
  }
}

/** The person's own past daily cards (readable under RLS). */
export async function getDiary(limit = 60): Promise<DiaryEntry[]> {
  try {
    await ensureUser();
    const { data } = await supabase.from('readings').select('id, cards, text, created_at')
      .eq('kind', 'daily').order('created_at', { ascending: false }).limit(limit);
    return (data ?? []) as DiaryEntry[];
  } catch {
    return [];
  }
}

export const REPORT_REASONS = ['offensive', 'incorrect', 'sensitive', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/**
 * Stores a report of an AI reading. Insert-only under RLS, as the signed-in anonymous user.
 * A missing or foreign reading id is dropped so the report itself still saves.
 */
export async function reportReading(input: { readingId?: string; reason: ReportReason; text?: string }): Promise<boolean> {
  try {
    const userId = await ensureUser();
    const trimmed = input.text?.trim().slice(0, 2000);
    const row = {
      user_id: userId,
      reason: input.reason,
      text: trimmed ? trimmed : null,
      reading_id: input.readingId ?? null,
    };
    const first = await supabase.from('reading_reports').insert(row);
    if (!first.error) return true;
    if (row.reading_id && (first.error.code === '23503' || first.error.code === '42501')) {
      const retry = await supabase.from('reading_reports').insert({ ...row, reading_id: null });
      return !retry.error;
    }
    return false;
  } catch {
    return false;
  }
}

/** Links this new account to the friend whose link brought it here (once, before the first reading). */
export async function claimInvite(code: string): Promise<boolean> {
  try {
    const r = (await requestReading({ kind: 'invited', code })) as unknown as { ok: boolean };
    return !!r?.ok;
  } catch {
    return false;
  }
}
