import { market } from '@/markets';
import type { DeckId, DrawnCard } from '@/decks';
import { ARCANA_COUNT, isMajorKey, majorsIn } from './arcana';
import { noteFeedbackReading } from './feedback';
import { SUPABASE_KEY, SUPABASE_URL } from './config';
import { clearCachedUser, ensureUser, getAccessToken, supabase } from './supabase';

export type Reading = {
  id: string;
  cards: DrawnCard[];
  positions: string[];
  text: string;
  freeLeft?: number | null;
  streak?: number;
  gift?: Gift | null;
  next?: NextGift | null;
  saved?: boolean;
  saveAvailable?: boolean;
  /** The question signalled self-harm: no cards, just the persona's caring note with the support line. */
  crisis?: boolean;
};

export type Gift = 'question' | 'special';
export type NextGift = { in: number; kind: Gift };
export type SharedView = {
  partnerName: string | null;
  streak: number;
  meToday: boolean;
  partnerToday: boolean;
  nudge: boolean;
  waiting: boolean;
  both: boolean;
  broken: boolean;
  saved?: boolean;
  saveAvailable?: boolean;
  savePending?: boolean;
};
export type Ritual = {
  streak: number; best: number; doneToday: boolean; next: NextGift | null; freeLeft: number; giftSpecials: number;
  saveAvailable?: boolean;
  savePending?: boolean;
  inviteCode?: string; invitesRewarded?: number;
  /** How they asked to be addressed, kept on the profile. */
  address?: 'f' | 'm' | 'n' | null;
  /** Joint daily streak. Null when this person has no partner yet. */
  shared?: SharedView | null;
  /** The friend who invited them, if neither person has a streak partner yet. */
  pairSuggested?: { name: string | null } | null;
};
export type DiaryEntry = {
  id: string;
  cards: DrawnCard[];
  text: string;
  created_at: string;
  question?: string | null;
  kind?: 'daily' | 'ask' | 'special';
};

export type ApiErrorCode = 'limit' | 'not_purchased' | 'too_short' | 'fair_use' | 'rate' | 'network' | 'busy' | 'generic';

const API_ERRORS: ApiErrorCode[] = ['limit', 'not_purchased', 'too_short', 'fair_use', 'rate', 'network', 'busy', 'generic'];

function asApiError(code: unknown, status?: number): ApiErrorCode {
  if (typeof code === 'string' && (API_ERRORS as string[]).includes(code)) return code as ApiErrorCode;
  if (status === 429) return 'rate';
  return 'generic';
}

/** What to tell the person when a reading did not arrive: no connection, the AI is busy, a short pause, or something else. */
export function readingErrorText(e: unknown): string {
  const code = e instanceof ApiError ? e.code : 'generic';
  const er = market.strings.errors;
  return code === 'network' ? er.network : code === 'busy' ? er.busy : code === 'rate' ? er.rate : er.generic;
}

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
  | { kind: 'special'; specialId: string; question?: string }
  | { kind: 'year' };

export type ReadingHooks = {
  onMeta?: (partial: Reading) => void;
  onText?: (text: string) => void;
};

const STREAM_KINDS = new Set(['daily', 'ask', 'special', 'year']);

function asReading(data: unknown): Reading {
  return data as Reading;
}

async function parseJsonReading(res: Response): Promise<Reading> {
  let payload: { error?: unknown } & Partial<Reading> = {};
  try {
    payload = await res.json();
  } catch {
    throw new ApiError(asApiError(undefined, res.status));
  }
  if (!res.ok) throw new ApiError(asApiError(payload?.error, res.status));
  return asReading(payload);
}

async function readSseReading(res: Response, hooks?: ReadingHooks): Promise<Reading> {
  const apply = (event: string, data: Record<string, unknown>, acc: { reading: Reading | null; text: string }) => {
    if (event === 'meta') {
      acc.reading = {
        id: typeof data.id === 'string' ? data.id : 'streaming',
        cards: (data.cards as Reading['cards']) ?? [],
        positions: (data.positions as string[]) ?? [],
        text: acc.text,
      };
      hooks?.onMeta?.(acc.reading);
    } else if (event === 'delta' && typeof data.text === 'string') {
      acc.text = data.text;
      if (acc.reading) acc.reading = { ...acc.reading, text: acc.text };
      hooks?.onText?.(acc.text);
    } else if (event === 'replace' && typeof data.text === 'string') {
      acc.text = data.text;
      if (acc.reading) acc.reading = { ...acc.reading, text: acc.text };
      hooks?.onText?.(acc.text);
    } else if (event === 'done') {
      acc.reading = asReading(data);
      acc.text = acc.reading.text ?? acc.text;
    } else if (event === 'error') {
      throw new ApiError(asApiError(data.error, res.status));
    }
  };

  const acc = { reading: null as Reading | null, text: '' };
  const consume = (block: string) => {
    let event = 'message';
    const dataLines: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) return;
    apply(event, JSON.parse(dataLines.join('')) as Record<string, unknown>, acc);
  };

  const reader = res.body?.getReader?.();
  if (reader) {
    const decoder = new TextDecoder();
    let buf = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const parts = buf.split('\n\n');
      buf = parts.pop() ?? '';
      for (const part of parts) consume(part);
    }
    buf += decoder.decode();
    if (buf.trim()) consume(buf);
  } else {
    const raw = await res.text();
    for (const part of raw.split('\n\n')) if (part.trim()) consume(part);
  }
  if (!acc.reading?.id || acc.reading.id === 'streaming') throw new ApiError('generic');
  return acc.reading;
}

async function invokeReading(body: Body): Promise<Reading> {
  const { data, error } = await supabase.functions.invoke('reading', { body: { ...body, market: market.id } });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let code: ApiErrorCode = 'generic';
    if (ctx && typeof ctx.json === 'function') {
      try {
        const payload = await ctx.json();
        code = asApiError(payload?.error, ctx.status);
      } catch {
        code = asApiError(undefined, ctx.status);
      }
    } else {
      code = 'network';
    }
    throw new ApiError(code);
  }
  return asReading(data);
}

export async function requestReading(body: Body, hooks?: ReadingHooks): Promise<Reading> {
  await ensureUser();
  const wantsStream = STREAM_KINDS.has(body.kind);
  let reading: Reading;
  if (wantsStream) {
    try {
      const token = await getAccessToken();
      const res = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/functions/v1/reading`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          apikey: SUPABASE_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...body, market: market.id, stream: true }),
      });
      const ct = res.headers.get('content-type') ?? '';
      // Rollout race: an older function still answers JSON even when stream was asked.
      if (!res.ok || !ct.includes('text/event-stream')) reading = await parseJsonReading(res);
      else reading = await readSseReading(res, hooks);
    } catch (e) {
      if (e instanceof ApiError) throw e;
      reading = await invokeReading(body);
    }
  } else {
    reading = await invokeReading(body);
  }
  if ((body.kind === 'daily' || body.kind === 'ask' || body.kind === 'special' || body.kind === 'year') && reading?.id) {
    void noteFeedbackReading(reading.id);
  }
  return reading;
}

/** Deletes the anonymous account server-side, then signs out so a fresh one is created next time. */
export async function deleteMyData(): Promise<boolean> {
  await ensureUser();
  const { error } = await supabase.functions.invoke('delete-me', { body: {} });
  if (error) return false;
  clearCachedUser();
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

/** Keeps how the person wants to be addressed on their profile (best effort; the phone keeps its own copy too). */
export async function saveAddressPref(address: 'f' | 'm' | 'n') {
  try {
    await ensureUser();
    await supabase.functions.invoke('reading', { body: { kind: 'address', market: market.id, address } });
  } catch {
    /* the local copy still works */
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

/**
 * Major Arcana this person has already drawn, from their own readings (RLS).
 * History is the record, so older readings count without a separate table.
 * Null when the read failed, so the caller can keep what it already showed.
 */
export async function getDiscoveredArcana(): Promise<string[] | null> {
  try {
    await ensureUser();
    const found = new Set<string>();
    const page = 400;
    for (let from = 0; found.size < ARCANA_COUNT && from < 8000; from += page) {
      const { data, error } = await supabase.from('readings').select('cards').order('created_at', { ascending: true }).range(from, from + page - 1);
      if (error) return null;
      const rows = (data ?? []) as { cards: { key: string }[] | null }[];
      for (const row of rows) {
        for (const key of majorsIn(row.cards ?? [])) {
          if (isMajorKey(key)) found.add(key);
        }
      }
      if (rows.length < page) break;
    }
    return [...found].sort();
  } catch {
    return null;
  }
}

/** The person's own past readings (readable under RLS). Home's week strip asks only for daily cards. */
export async function getDiary(limit = 60, kinds: ('daily' | 'ask' | 'special')[] = ['daily']): Promise<DiaryEntry[]> {
  try {
    await ensureUser();
    const { data, error } = await supabase.from('readings').select('id, cards, text, created_at, question, kind')
      .in('kind', kinds).order('created_at', { ascending: false }).limit(limit);
    if (error) return [];
    return (data ?? []) as DiaryEntry[];
  } catch {
    return [];
  }
}

/** The person's saved 2027 reading, if the server already wrote one. Does not draw a new spread. */
export async function getYearForecast(): Promise<Reading | null> {
  try {
    await ensureUser();
    const { data } = await supabase.from('readings').select('id, cards, text')
      .eq('kind', 'special').eq('special_id', 'previsao2027')
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (!data?.cards || !data.text) return null;
    return { id: data.id, cards: data.cards, positions: [...market.strings.year2027.positions], text: data.text };
  } catch {
    return null;
  }
}

/** Pair a shared daily streak. Does not spend a question and does not claim the invite bonus. */
export async function pairStreak(body: { code?: string; with?: 'inviter' }): Promise<{ ok: boolean; reason?: string; partnerName?: string | null }> {
  try {
    await ensureUser();
    const { data, error } = await supabase.functions.invoke('reading', { body: { kind: 'pair', market: market.id, ...body } });
    if (error || !data || typeof data !== 'object') return { ok: false, reason: 'unknown' };
    return data as { ok: boolean; reason?: string; partnerName?: string | null };
  } catch {
    return { ok: false, reason: 'unknown' };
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
