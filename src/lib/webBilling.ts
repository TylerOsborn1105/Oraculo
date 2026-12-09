import AsyncStorage from '@react-native-async-storage/async-storage';
// Web-only purchases through Stripe Checkout (handled by the `billing` edge function).
import { market } from '@/markets';
import { ensureUser, supabase } from './supabase';
import { track } from './track';

export type WebPlan = 'monthly' | 'yearly' | 'yearly_offer' | 'pass_month' | 'pass_year' | 'pass_year_offer' | 'special' | 'questions3';
export type WebPlans = { currency: string; locale: string; amounts: Record<WebPlan, number>; trialDays: number; pix: boolean };
export type WebStatus = { premium: boolean; premiumUntil: string | null; specials: Record<string, number>; comp?: boolean };

async function call<T>(body: Record<string, unknown>): Promise<T> {
  await ensureUser();
  const { data, error } = await supabase.functions.invoke('billing', { body: { market: market.id, ...body } });
  if (error) throw error;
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
  return new Intl.NumberFormat(p.locale, { style: 'currency', currency: p.currency.toUpperCase() }).format(cents / 100);
}

/** Sends the browser to Stripe Checkout. Comes back to `path` with ?checkout=success&session_id=… */
export async function startCheckout(plan: WebPlan, path: string, specialId?: string): Promise<boolean> {
  try {
    track('checkout_start', { plan, specialId });
    const { url } = await call<{ url: string }>({ action: 'checkout', plan, specialId, path });
    if (url && typeof window !== 'undefined') {
      window.location.href = url;
      return true;
    }
  } catch {
    /* fall through */
  }
  return false;
}

export async function confirmCheckout(sessionId: string): Promise<WebStatus | null> {
  try {
    const r = await call<WebStatus & { ok?: boolean; plan?: string }>({ action: 'confirm', sessionId });
    clearCheckoutParams();
    if (r?.ok) {
      track('purchase', { plan: r.plan, via: 'stripe' });
      // A buyer is the most motivated person to keep the app: bring the home-screen banner back.
      AsyncStorage.removeItem('install_dismissed_at').catch(() => {});
    }
    return r;
  } catch {
    return null;
  }
}

export async function getWebStatus(): Promise<WebStatus | null> {
  try {
    return await call<WebStatus>({ action: 'status' });
  } catch {
    return null;
  }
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

/** Restore by email, step 1: sends a 6-digit code if this email paid before (same answer either way). */
export async function restoreStart(email: string): Promise<'sent' | 'rate' | 'unavailable' | 'bad_email' | 'error'> {
  try {
    await call<{ ok: boolean }>({ action: 'restore_start', email });
    return 'sent';
  } catch (e) {
    return (await errorCode(e)) as 'rate' | 'unavailable' | 'bad_email' | 'error';
  }
}

/** Restore by email, step 2: the code moves that Premium onto this browser's account. */
export async function restoreConfirm(email: string, code: string): Promise<{ ok: boolean; premium?: boolean; error?: string }> {
  try {
    const r = await call<WebStatus & { ok: boolean }>({ action: 'restore_confirm', email, code });
    if (r.ok) track('restore', { premium: r.premium });
    return { ok: !!r.ok, premium: r.premium };
  } catch (e) {
    return { ok: false, error: await errorCode(e) };
  }
}

async function errorCode(e: unknown): Promise<string> {
  const ctx = (e as { context?: Response }).context;
  try {
    return (ctx && typeof ctx.json === 'function' && (await ctx.json())?.error) || 'error';
  } catch {
    return 'error';
  }
}
