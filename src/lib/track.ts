import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { market } from '@/markets';
import { SUPABASE_KEY, SUPABASE_URL } from './config';
import { ensureUser, getAccessToken, looksLikeBot, supabase } from './supabase';
import {
  ACQ_KEY,
  acqEventProps,
  detectAcq,
  parseStoredAcq,
  resolveFirstTouch,
  type AcqTouch,
} from './acq';
import { FLOW_VERSION } from './goalFlow';

// First-party funnel events (Supabase `events` table). No third-party SDKs, no cookies.
const REF_KEY = 'ref_v1';
const SID_KEY = 'share_sid_v1';
const FIRST_KEY = 'first_open_v1';
const INVITE_KEY = 'invite_v1';
const INVITED_KEY = 'invited_v1';
const PAIR_KEY = 'pair_v1';
const QUEUE_KEY = 'event_queue_v1';
const FUNNEL_EVENTS = new Set([
  'onboarding_complete',
  'goal_flow_view',
  'goal_answer',
  'goal_commitment',
  'goal_flow_skip',
  'paywall_dismiss',
  'paywall_view',
  'checkout_start',
  'purchase',
]);
let ref: string | null = null;
let shareSid: string | null = null;
let acq: AcqTouch | null = null;
let invited = false;
let flushing = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let queueChain: Promise<void> = Promise.resolve();

function withQueue<T>(fn: () => Promise<T>): Promise<T> {
  const next = queueChain.then(fn, fn);
  queueChain = next.then(() => undefined, () => undefined);
  return next;
}

function eventId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function asQueued(row: Partial<QueuedEvent> & { name?: string }): QueuedEvent | null {
  if (!row || typeof row.name !== 'string') return null;
  return {
    id: typeof row.id === 'string' && row.id ? row.id : eventId(),
    name: row.name,
    props: row.props && typeof row.props === 'object' ? row.props : {},
    ref: row.ref ?? null,
    market: typeof row.market === 'string' ? row.market : market.id,
  };
}

type QueuedEvent = { id: string; name: string; props: Record<string, unknown>; ref: string | null; market: string };

/** A friend's link: ?i=<their code>, optionally &p=casal (couple reading) and &n=<their first name>. */
export type InviteContext = { code: string; kind: 'friend' | 'casal'; name: string | null };

export async function getInvite(): Promise<InviteContext | null> {
  const raw = await AsyncStorage.getItem(INVITE_KEY).catch(() => null);
  return raw ? (JSON.parse(raw) as InviteContext) : null;
}

export async function clearInvite() {
  await AsyncStorage.removeItem(INVITE_KEY).catch(() => {});
}

async function loadInvited() {
  invited = (await AsyncStorage.getItem(INVITED_KEY).catch(() => null)) === '1';
  if (!invited && (await AsyncStorage.getItem(INVITE_KEY).catch(() => null))) invited = true;
}

/** Remember that this person arrived through a friend's invite, even after the code is claimed. */
export async function markInvited() {
  invited = true;
  await AsyncStorage.setItem(INVITED_KEY, '1').catch(() => {});
}

export function isInvitedUser() {
  return invited;
}

function withFunnel(name: string, props: Record<string, unknown>) {
  if (!FUNNEL_EVENTS.has(name)) return props;
  return {
    ...props,
    flow_version: typeof props.flow_version === 'string' ? props.flow_version : FLOW_VERSION,
    market: market.id,
    invited: invited,
  };
}

/** A shared-streak link (`?par=`), kept until it is claimed. Separate from the bonus-question invite. */
export async function getPair(): Promise<string | null> {
  const raw = await AsyncStorage.getItem(PAIR_KEY).catch(() => null);
  return raw && /^[a-z0-9]{5,12}$/.test(raw) ? raw : null;
}

export async function clearPair() {
  await AsyncStorage.removeItem(PAIR_KEY).catch(() => {});
}

function landingSignals() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return { search: '', referrer: null as string | null, userAgent: null as string | null };
  }
  return {
    search: window.location.search,
    referrer: typeof document !== 'undefined' ? document.referrer || null : null,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent || null : null,
  };
}

/** First-touch marketing source, stored separately from the creator ref. */
async function captureAcq(alreadyOpened: boolean) {
  const stored = parseStoredAcq(await AsyncStorage.getItem(ACQ_KEY).catch(() => null));
  const detected = detectAcq(landingSignals());
  acq = resolveFirstTouch({ stored, alreadyOpened, detected });
  if (!stored && acq) await AsyncStorage.setItem(ACQ_KEY, JSON.stringify(acq)).catch(() => {});
}

/** Reads a creator code from the link (?c=maria) and keeps the first one ever seen. */
export async function captureRef() {
  const stored = await AsyncStorage.getItem(REF_KEY).catch(() => null);
  const alreadyOpened = !!(await AsyncStorage.getItem(FIRST_KEY).catch(() => null));
  let fromUrl: string | null = null;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const q = new URLSearchParams(window.location.search);
    const c = q.get('c');
    if (c && /^[a-z0-9_-]{2,30}$/i.test(c)) fromUrl = c.toLowerCase();
    // Friend-share growth loop: ?ref=share (optional &sid=). First touch only, same as a creator code.
    const shareRef = q.get('ref');
    if (!fromUrl && shareRef === 'share') fromUrl = 'share';
    const incomingSid = (q.get('sid') ?? '').replace(/[^a-z0-9]/gi, '').slice(0, 16).toLowerCase();
    const storedSid = await AsyncStorage.getItem(SID_KEY).catch(() => null);
    // First share sid wins, same as the first creator code. A later link never overwrites it.
    const creatorAlready = !!(stored && stored !== 'share' && stored !== 'invite');
    if (!storedSid && !creatorAlready && shareRef === 'share' && incomingSid) {
      await AsyncStorage.setItem(SID_KEY, incomingSid).catch(() => {});
      shareSid = incomingSid;
    } else {
      shareSid = storedSid;
    }
    // Streak pairing. Stored even for someone who already opened the app. Never becomes the creator ref.
    const par = q.get('par');
    if (par && /^[a-z0-9]{5,12}$/i.test(par)) {
      await AsyncStorage.setItem(PAIR_KEY, par.toLowerCase()).catch(() => {});
    }
    const i = q.get('i');
    if (i && /^[a-z0-9]{5,12}$/i.test(i) && !alreadyOpened) {
      const n = (q.get('n') ?? '').replace(/[^\p{L} '-]/gu, '').trim().slice(0, 24);
      const invite: InviteContext = { code: i.toLowerCase(), kind: q.get('p') === 'casal' ? 'casal' : 'friend', name: n || null };
      await AsyncStorage.setItem(INVITE_KEY, JSON.stringify(invite)).catch(() => {});
      await markInvited();
      if (!fromUrl) fromUrl = 'invite';
    }
  }
  await loadInvited();
  if (stored === 'invite' || fromUrl === 'invite') await markInvited();
  ref = stored ?? fromUrl;
  if (!stored && fromUrl) await AsyncStorage.setItem(REF_KEY, fromUrl).catch(() => {});
  await captureAcq(alreadyOpened);
  if (!alreadyOpened) {
    await AsyncStorage.setItem(FIRST_KEY, '1').catch(() => {});
    const referrer = Platform.OS === 'web' && typeof document !== 'undefined' && document.referrer
      ? new URL(document.referrer).hostname : undefined;
    track('first_open', { platform: Platform.OS, referrer });
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const q = new URLSearchParams(window.location.search);
    if (q.get('ref') === 'share') {
      const sid = (q.get('sid') ?? '').replace(/[^a-z0-9]/gi, '').slice(0, 16);
      const seenKey = `share_visit_${sid || 'share'}`;
      const sendVisit = () => track('share_visit', { sid: sid || undefined, platform: Platform.OS });
      try {
        if (!sessionStorage.getItem(seenKey)) {
          sessionStorage.setItem(seenKey, '1');
          // Automated visits get no account until a tap. Log the share visit on that first tap.
          if (looksLikeBot) window.addEventListener('pointerdown', sendVisit, { once: true, capture: true });
          else sendVisit();
        }
      } catch {
        sendVisit();
      }
    }
  }
  void flushEventQueue();
}

/** The creator code this person arrived with (first touch), if any. */
export const creatorRef = () => (ref && ref !== 'invite' && ref !== 'share' ? ref : null);

/** The first share id this person arrived with, if any. */
export const firstShareSid = () => shareSid;

/** The first-touch marketing source, if this visit (or an earlier one) recorded one. */
export const firstTouchAcq = () => acq;

function withShareSid(props: Record<string, unknown>) {
  if (shareSid && props.sid == null && ref === 'share') return { ...props, sid: shareSid };
  return props;
}

function withAcq(props: Record<string, unknown>) {
  const extra = acqEventProps(acq);
  if (!Object.keys(extra).length) return props;
  // First-touch fields win so a later screen cannot rewrite the landing source.
  return { ...props, ...extra };
}

async function readQueue(): Promise<QueuedEvent[]> {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) as Partial<QueuedEvent>[] : [];
    if (!Array.isArray(parsed)) return [];
    const rows = parsed.map(asQueued).filter((row): row is QueuedEvent => !!row);
    // Older queued rows had no id. Persist one so a later flush can drop the same row.
    if (parsed.some((row) => !row?.id)) await writeQueue(rows);
    return rows;
  } catch {
    return [];
  }
}

async function writeQueue(rows: QueuedEvent[]) {
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(rows.slice(-80))).catch(() => {});
}

async function enqueue(row: QueuedEvent) {
  await withQueue(async () => {
    const rows = await readQueue();
    if (rows.some((queued) => queued.id === row.id)) return;
    rows.push(row);
    await writeQueue(rows);
  });
}

function scheduleFlushRetry() {
  if (retryTimer) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void flushEventQueue();
  }, 900);
}

function offlineNow() {
  return Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.onLine === false;
}

async function insertEvent(row: QueuedEvent, keepalive = false) {
  const userId = await ensureUser();
  if (keepalive && Platform.OS === 'web' && typeof fetch === 'function') {
    const token = await getAccessToken();
    const res = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/rest/v1/events`, {
      method: 'POST',
      keepalive: true,
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ user_id: userId, name: row.name, props: row.props, ref: row.ref, market: row.market }),
    });
    if (!res.ok) throw new Error('event insert failed');
    return;
  }
  const { error } = await supabase.from('events').insert({
    user_id: userId, name: row.name, props: row.props, ref: row.ref, market: row.market,
  });
  if (error) throw error;
}

/** Send queued events after the phone is back online. Never throws. One insert per queued id. */
export async function flushEventQueue() {
  if (flushing || offlineNow()) return;
  flushing = true;
  try {
    for (;;) {
      const row = await withQueue(async () => {
        const rows = await readQueue();
        return rows[0] ?? null;
      });
      if (!row) return;
      try {
        await insertEvent(row);
      } catch {
        scheduleFlushRetry();
        return;
      }
      await withQueue(async () => {
        const rows = await readQueue();
        await writeQueue(rows.filter((queued) => queued.id !== row.id));
      });
    }
  } finally {
    flushing = false;
  }
}

function kickFlush() {
  void flushEventQueue();
  // The radio can lag the browser `online` event. Try again shortly if anything is still queued.
  scheduleFlushRetry();
}

if (Platform.OS === 'web' && typeof window !== 'undefined') {
  window.addEventListener('online', kickFlush);
  window.addEventListener('focus', kickFlush);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') kickFlush();
    });
  }
}

/**
 * Insert one event and wait. Offline or a failed insert goes on a local queue
 * and is sent after reconnect. Never throws.
 */
export async function trackNow(name: string, props: Record<string, unknown> = {}, opts?: { keepalive?: boolean }) {
  const row: QueuedEvent = { id: eventId(), name, props: withFunnel(name, withAcq(withShareSid(props))), ref, market: market.id };
  try {
    if (offlineNow()) {
      await enqueue(row);
      return false;
    }
    await insertEvent(row, !!opts?.keepalive);
    void flushEventQueue();
    return true;
  } catch {
    await enqueue(row);
    return false;
  }
}

/** Fire-and-forget. Never throws, never blocks the UI. */
export function track(name: string, props: Record<string, unknown> = {}) {
  void trackNow(name, props);
}
