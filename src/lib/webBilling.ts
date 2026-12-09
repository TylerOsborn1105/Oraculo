import AsyncStorage from '@react-native-async-storage/async-storage';
// Web-only purchases through Stripe Checkout (handled by the `billing` edge function).
import { market } from '@/markets';
import { ensureUser, supabase } from './supabase';
import { track } from './track';

export type WebPlan = 'monthly' | 'yearly' | 'yearly_offer' | 'pass_month' | 'pass_year' | 'pass_year_offer' | 'special' | 'specials3' | 'questions3';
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
