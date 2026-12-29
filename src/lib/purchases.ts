import { Platform } from 'react-native';
import { REVENUECAT_ANDROID_KEY } from './config';
import { ensureUser } from './supabase';
import { formatMoney, getWebPlans, getWebStatus, invalidateWebStatus, leadPlanOf, startCheckout } from './webBilling';
import { market } from '@/markets';

const WEB = Platform.OS === 'web';

// RevenueCat needs a development/production build (not Expo Go). We load it lazily so the
// app still runs in Expo Go for UI work; purchases just report "unavailable" there.
type RC = typeof import('react-native-purchases').default;
let rc: RC | null = null;
let ready = false;

export const ENTITLEMENT = 'premium';

async function load(): Promise<RC | null> {
  if (rc) return rc;
  try {
    rc = (await import('react-native-purchases')).default;
    return rc;
  } catch {
    return null;
  }
}

export async function initPurchases() {
  if (WEB) return;
  const key = Platform.OS === 'android' ? REVENUECAT_ANDROID_KEY : undefined;
  const P = await load();
  if (!P || !key || ready) return;
  try {
    const appUserID = await ensureUser();
    P.configure({ apiKey: key, appUserID });
    ready = true;
  } catch {
    /* stays unavailable */
  }
}

export async function isPremium(): Promise<boolean> {
  // A creator comp is Premium on the server (creator_comps via billing status), same as a Stripe
  // purchase. Play Billing still wins when it is active.
  if (!WEB) {
    const P = await load();
    if (P && ready) {
      try {
        const info = await P.getCustomerInfo();
        if (info.entitlements.active[ENTITLEMENT]) return true;
      } catch {
        /* the server grant still counts */
      }
    }
  }
  return !!(await getWebStatus())?.premium;
}

export type Plan = {
  id: 'monthly' | 'yearly';
  price: string;
  /** Price per month, formatted, for the yearly plan comparison. */
  monthlyEquivalent?: string;
  /** Free-trial length in days, if the store offers one for this plan. */
  trialDays?: number;
  pkg: unknown;
};

type RcProduct = {
  priceString: string;
  pricePerMonthString?: string | null;
  defaultOption?: { freePhase?: { billingPeriod?: { unit?: string; value?: number } } | null } | null;
};

function trialDays(p: RcProduct): number | undefined {
  const bp = p.defaultOption?.freePhase?.billingPeriod;
  if (!bp?.value) return undefined;
  return bp.unit === 'WEEK' ? bp.value * 7 : bp.unit === 'MONTH' ? bp.value * 30 : bp.value;
}

function toPlan(id: Plan['id'], pkg: { product: RcProduct }): Plan {
  return { id, price: pkg.product.priceString, monthlyEquivalent: pkg.product.pricePerMonthString ?? undefined, trialDays: trialDays(pkg.product), pkg };
}

export async function getPlans(): Promise<Plan[]> {
  if (WEB) {
    const p = await getWebPlans();
    if (!p) return [];
    const yearly = { id: 'yearly' as const, price: formatMoney(p.amounts.yearly, p), monthlyEquivalent: formatMoney(Math.round(p.amounts.yearly / 12), p), trialDays: p.trialDays, pkg: null };
    const monthly = { id: 'monthly' as const, price: formatMoney(p.amounts.monthly, p), pkg: null };
    return leadPlanOf(p) === 'monthly' ? [monthly, yearly] : [yearly, monthly];
  }
  const P = await load();
  if (!P || !ready) return [];
  try {
    const offerings = await P.getOfferings();
    const cur = offerings.current;
    const plans: Plan[] = [];
    if (cur?.annual) plans.push(toPlan('yearly', cur.annual as never));
    if (cur?.monthly) plans.push(toPlan('monthly', cur.monthly as never));
    return plans;
  } catch {
    return [];
  }
}

/** Returns true when the user ends up premium. Cancelling returns false without throwing. */
export async function buyPlan(plan: Plan, opts?: { pix?: boolean; returnPath?: string }): Promise<boolean> {
  if (WEB) {
    const webPlan = opts?.pix ? (plan.id === 'yearly' ? 'pass_year' : 'pass_month') : plan.id;
    await startCheckout(webPlan, opts?.returnPath ?? '/paywall');
    return false; // the page navigates to Stripe; premium is confirmed on return
  }
  const P = await load();
  if (!P || !ready) return false;
  try {
    const { customerInfo } = await P.purchasePackage(plan.pkg as never);
    return !!customerInfo.entitlements.active[ENTITLEMENT];
  } catch {
    return false;
  }
}

export async function getProductPrices(ids: string[]): Promise<Record<string, string>> {
  if (WEB) {
    const p = await getWebPlans();
    return p ? Object.fromEntries(ids.map((id) => [id, formatMoney(p.amounts.special, p)])) : {};
  }
  const P = await load();
  if (!P || !ready) return {};
  try {
    const products = await P.getProducts(ids, P.PRODUCT_CATEGORY.NON_SUBSCRIPTION);
    return Object.fromEntries(products.map((p) => [p.identifier, p.priceString]));
  } catch {
    return {};
  }
}

/** One-off reading purchase (consumable). */
export async function buyProduct(productId: string, returnPath?: string): Promise<boolean> {
  if (WEB) {
    const sp = market.specials.find((x) => x.productId === productId);
    if (!sp) return false;
    // true = redirecting to Stripe Checkout.
    return (await startCheckout('special', returnPath ?? `/special/${sp.id}`, sp.id)) === true;
  }
  const P = await load();
  if (!P || !ready) return false;
  try {
    const [product] = await P.getProducts([productId], P.PRODUCT_CATEGORY.NON_SUBSCRIPTION);
    if (!product) return false;
    await P.purchaseStoreProduct(product);
    return true;
  } catch {
    return false;
  }
}

/** Three special readings, usable on any of them. Web only (Stripe); Play has no such product. */
export async function buySpecialBundle(returnPath?: string): Promise<boolean> {
  if (!WEB) return false;
  return (await startCheckout('specials3', returnPath ?? '/')) === true;
}

export async function restore(): Promise<boolean> {
  if (!WEB) {
    const P = await load();
    if (P && ready) {
      try {
        const info = await P.restorePurchases();
        if (info.entitlements.active[ENTITLEMENT]) return true;
      } catch {
        /* a creator comp is restored from the server, below */
      }
    }
  }
  invalidateWebStatus();
  return !!(await getWebStatus())?.premium;
}
