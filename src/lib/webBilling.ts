import AsyncStorage from '@react-native-async-storage/async-storage';
// Web-only purchases through Stripe Checkout (handled by the `billing` edge function).
import { Platform } from 'react-native';
import { market } from '@/markets';
import { ensureUser, supabase } from './supabase';
import { track } from './track';

export type WebPlan = 'monthly' | 'yearly' | 'yearly_offer' | 'pass_month' | 'pass_year' | 'pass_year_offer' | 'special' | 'specials3' | 'questions3' | 'reading1' | 'readings3';
export type WebPlans = { currency: string; locale: string; amounts: Record<WebPlan, number>; trialDays: number; pix: boolean };
export type WebStatus = { premium: boolean; premiumUntil: string | null; specials: Record<string, number>; comp?: boolean };

export class BillingError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = 'BillingError';
  }
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  await ensureUser();
  const { data, error } = await supabase.functions.invoke('billing', { body: { market: market.id, ...body } });
  if (error) {
    const ctx = (error as { context?: { json?: () => Promise<{ error?: string }> } }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const payload = await ctx.json();
        if (payload?.error) throw new BillingError(payload.error);
      } catch (e) {
        if (e instanceof BillingError) throw e;
      }
    }
    throw error;
  }
  return data as T;
}

let plansCache: WebPlans | null = null;
export async function getWebPlans(): Promise<WebPlans | null> {
  try {
    plansCache ??= await call<WebPlans>({ action: 'plans' });
    return plansCache;
  } catch {
    return null;
  }
}

export function formatMoney(cents: number, p: Pick<WebPlans, 'currency' | 'locale'>) {
  // Mexico: "$239 MXN", and "$13.25 MXN" when there are cents. Brazil keeps Intl (R$).
  if ((p.currency || '').toLowerCase() === 'mxn') {
    const amount = cents / 100;
    const body = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
    return `$${body} MXN`;
  }
  return new Intl.NumberFormat(p.locale, { style: 'currency', currency: p.currency.toUpperCase() }).format(cents / 100);
}

/** True when this account may still take the welcome price. null if the server couldn't say. */
export async function welcomeOfferOpen(): Promise<boolean | null> {
  try {
    const r = await call<{ eligible: boolean }>({ action: 'offer' });
    return !!r.eligible;
  } catch {
    return null;
  }
}

/** Sends the browser to Stripe Checkout. Comes back to `path` with ?checkout=success&session_id=… */
export async function startCheckout(plan: WebPlan, path: string, specialId?: string): Promise<true | false | 'offer_used'> {
  try {
    track('checkout_start', { plan, specialId });
    invalidateWebStatus();
    const { url } = await call<{ url: string }>({ action: 'checkout', plan, specialId, path });
    if (url && typeof window !== 'undefined') {
      window.location.href = url;
      return true;
    }
  } catch (e) {
    if (e instanceof BillingError && e.code === 'offer_used') return 'offer_used';
  }
  return false;
}

export async function confirmCheckout(sessionId: string): Promise<(WebStatus & { plan?: string }) | null> {
  try {
    const r = await call<WebStatus & { ok?: boolean; plan?: string }>({ action: 'confirm', sessionId });
    clearCheckoutParams();
    invalidateWebStatus();
    if (r?.ok) {
      track('purchase', { plan: r.plan, via: 'stripe' });
      // A buyer is the most motivated person to keep the app: bring the home-screen banner back.
      AsyncStorage.removeItem('install_dismissed_at').catch(() => {});
    }
    return r;
  } catch {
    invalidateWebStatus();
    return null;
  }
}

const STATUS_TTL_MS = 20_000;
let statusCache: { at: number; value: WebStatus } | null = null;
let statusInflight: Promise<WebStatus | null> | null = null;

/** Drop the short status cache after a purchase, confirm, portal return, or transfer. */
export function invalidateWebStatus() {
  statusCache = null;
}

export async function getWebStatus(): Promise<WebStatus | null> {
  if (statusCache && Date.now() - statusCache.at < STATUS_TTL_MS) return statusCache.value;
  if (statusInflight) return statusInflight;
  statusInflight = (async () => {
    try {
      const value = await call<WebStatus>({ action: 'status' });
      statusCache = { at: Date.now(), value };
      return value;
    } catch {
      return null;
    } finally {
      statusInflight = null;
    }
  })();
  return statusInflight;
}

/** Removes ?checkout=…&session_id=… from the address bar so a refresh doesn't re-confirm. */
export function clearCheckoutParams() {
  if (typeof window === 'undefined') return;
  const u = new URL(window.location.href);
  u.searchParams.delete('checkout');
  u.searchParams.delete('session_id');
  window.history.replaceState(null, '', u.pathname + (u.search ? u.search : ''));
}

/** Opens Stripe's customer portal (cancel, change card, invoices). Returns false if there's nothing to manage. */
export async function openBillingPortal(): Promise<boolean> {
  try {
    invalidateWebStatus();
    const { url } = await call<{ url?: string }>({ action: 'portal', path: '/settings' });
    if (url && typeof window !== 'undefined') {
      window.location.href = url;
      return true;
    }
  } catch {
    /* no web subscription */
  }
  return false;
}

let codeCache: string | null = null;
/** This account's private transfer code (moves Premium to another browser). */
export async function getTransferCode(): Promise<string | null> {
  try {
    codeCache ??= (await call<{ code: string }>({ action: 'transfer_code' })).code;
    return codeCache;
  } catch {
    return null;
  }
}

/** Moves the purchases of the account that owns `code` onto this browser's account. */
export async function redeemTransfer(code: string): Promise<{ ok: boolean; premium?: boolean; error?: string }> {
  try {
    const r = await call<WebStatus & { ok: boolean }>({ action: 'transfer_redeem', code });
    if (r.ok) {
      invalidateWebStatus();
      track('transfer_redeemed', { premium: r.premium });
    }
    return { ok: !!r.ok, premium: r.premium };
  } catch (e) {
    return { ok: false, error: await errorCode(e) };
  }
}

const PENDING_KEY = 'transfer_pending_v1';
/** The "open in browser" link carries ?t=<code>: remember it, redeem once the account is ready. */
export async function captureTransferParam() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const q = new URLSearchParams(window.location.search);
  const t = q.get('t');
  if (!t || !/^[A-Za-z0-9]{4}-?[A-Za-z0-9]{4}$/.test(t)) return;
  await AsyncStorage.setItem(PENDING_KEY, t).catch(() => {});
  q.delete('t');
  const rest = q.toString();
  window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash);
}

export async function redeemPendingTransfer(): Promise<boolean> {
  const t = await AsyncStorage.getItem(PENDING_KEY).catch(() => null);
  if (!t) return false;
  const r = await redeemTransfer(t);
  if (r.ok || r.error !== 'rate') await AsyncStorage.removeItem(PENDING_KEY).catch(() => {});
  return r.ok;
}

async function errorCode(e: unknown): Promise<string> {
  const ctx = (e as { context?: Response }).context;
  try {
    return (ctx && typeof ctx.json === 'function' && (await ctx.json())?.error) || 'error';
  } catch {
    return 'error';
  }
}
