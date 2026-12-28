import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { market } from '@/markets';
import { ensureUser, looksLikeBot, supabase } from './supabase';

// First-party funnel events (Supabase `events` table). No third-party SDKs, no cookies.
const REF_KEY = 'ref_v1';
const FIRST_KEY = 'first_open_v1';
const INVITE_KEY = 'invite_v1';
const PAIR_KEY = 'pair_v1';
let ref: string | null = null;

/** A friend's link: ?i=<their code>, optionally &p=casal (couple reading) and &n=<their first name>. */
export type InviteContext = { code: string; kind: 'friend' | 'casal'; name: string | null };

export async function getInvite(): Promise<InviteContext | null> {
  const raw = await AsyncStorage.getItem(INVITE_KEY).catch(() => null);
  return raw ? (JSON.parse(raw) as InviteContext) : null;
}

export async function clearInvite() {
  await AsyncStorage.removeItem(INVITE_KEY).catch(() => {});
}

/** A shared-streak link (`?par=`), kept until it is claimed. Separate from the bonus-question invite. */
export async function getPair(): Promise<string | null> {
  const raw = await AsyncStorage.getItem(PAIR_KEY).catch(() => null);
  return raw && /^[a-z0-9]{5,12}$/.test(raw) ? raw : null;
}

export async function clearPair() {
  await AsyncStorage.removeItem(PAIR_KEY).catch(() => {});
}

/** Reads a creator code from the link (?c=maria) and keeps the first one ever seen. */
export async function captureRef() {
  const stored = await AsyncStorage.getItem(REF_KEY).catch(() => null);
  let fromUrl: string | null = null;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const q = new URLSearchParams(window.location.search);
    const c = q.get('c');
    if (c && /^[a-z0-9_-]{2,30}$/i.test(c)) fromUrl = c.toLowerCase();
    // Friend-share growth loop: ?ref=share (optional &sid=). First touch only, same as a creator code.
    const shareRef = q.get('ref');
    if (!fromUrl && shareRef === 'share') fromUrl = 'share';
    // Streak pairing. Stored even for someone who already opened the app. Never becomes the creator ref.
    const par = q.get('par');
    if (par && /^[a-z0-9]{5,12}$/i.test(par)) {
      await AsyncStorage.setItem(PAIR_KEY, par.toLowerCase()).catch(() => {});
    }
    const i = q.get('i');
    if (i && /^[a-z0-9]{5,12}$/i.test(i) && !(await AsyncStorage.getItem(FIRST_KEY).catch(() => null))) {
      const n = (q.get('n') ?? '').replace(/[^\p{L} '-]/gu, '').trim().slice(0, 24);
      const invite: InviteContext = { code: i.toLowerCase(), kind: q.get('p') === 'casal' ? 'casal' : 'friend', name: n || null };
      await AsyncStorage.setItem(INVITE_KEY, JSON.stringify(invite)).catch(() => {});
      if (!fromUrl) fromUrl = 'invite';
    }
  }
  ref = stored ?? fromUrl;
  if (!stored && fromUrl) await AsyncStorage.setItem(REF_KEY, fromUrl).catch(() => {});
  if (!(await AsyncStorage.getItem(FIRST_KEY).catch(() => null))) {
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
}

/** The creator code this person arrived with (first touch), if any. */
export const creatorRef = () => (ref && ref !== 'invite' && ref !== 'share' ? ref : null);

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
