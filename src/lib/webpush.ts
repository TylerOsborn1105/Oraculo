import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { market } from '@/markets';
import { isIOS, isStandalone } from './pwa';
import { ensureUser, supabase } from './supabase';
import { track } from './track';

// Web push for every web platform. iPhone only allows it once the site is on the home screen (iOS 16.4+).

export type PushState = 'unsupported' | 'install-first' | 'denied' | 'on' | 'off';

function supported() {
  return Platform.OS === 'web' && typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export async function pushState(): Promise<PushState> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return 'unsupported';
  if (isIOS() && !isStandalone()) return 'install-first';
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'off';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? 'on' : 'off';
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  await ensureUser();
  const { data, error } = await supabase.functions.invoke('push', { body });
  if (error) throw error;
  return data as T;
}

function keyBytes(base64url: string) {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function save(sub: PushSubscription) {
  await call({
    action: 'subscribe',
    subscription: sub.toJSON(),
    market: market.id,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    platform: isIOS() ? 'ios' : /android/i.test(navigator.userAgent) ? 'android' : 'desktop',
  });
}

/** Asks permission (must run from a tap), subscribes this browser and registers it. */
export async function enablePush(where: string): Promise<PushState> {
  if (!supported()) return pushState();
  track('push_prompt', { where });
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    track('push_denied', { where, permission });
    return pushState();
  }
  try {
    const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'));
    await navigator.serviceWorker.ready;
    const { key } = await call<{ key: string }>({ action: 'key' });
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
    await save(sub);
    track('push_enabled', { where });
    return 'on';
  } catch (e) {
    track('push_error', { where, message: String(e).slice(0, 120) });
    return pushState();
  }
}

export async function disablePush() {
  const reg = await navigator.serviceWorker?.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await call({ action: 'unsubscribe', endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  track('push_disabled');
}

/** On every visit: keep the server copy fresh (time zone, market, endpoint rotations). */
export async function refreshPush() {
  if (!supported() || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) await save(sub).catch(() => {});
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('from') === 'push') track('push_open');
}

const ASKED_KEY = 'push_asked_at';
/** Whether to show our own "shall I remind you?" card (not more than every 4 days after a "not now"). */
export async function shouldAsk(): Promise<boolean> {
  const v = await AsyncStorage.getItem(ASKED_KEY).catch(() => null);
  return !v || Date.now() - Number(v) > 4 * 86400000;
}
export async function snoozeAsk() {
  await AsyncStorage.setItem(ASKED_KEY, String(Date.now())).catch(() => {});
}
