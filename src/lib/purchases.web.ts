import { market } from '@/markets';
import { formatMoney, getWebPlans, getWebStatus, invalidateWebStatus, leadPlanOf, startCheckout } from './webBilling';

export const ENTITLEMENT = 'premium';

// Web checkout is Stripe (webBilling). RevenueCat is native-only and is not part of this bundle.
export async function initPurchases() {}

export async function isPremium(): Promise<boolean> {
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

export async function getPlans(): Promise<Plan[]> {
  const p = await getWebPlans();
  if (!p) return [];
  const yearly = { id: 'yearly' as const, price: formatMoney(p.amounts.yearly, p), monthlyEquivalent: formatMoney(Math.round(p.amounts.yearly / 12), p), trialDays: p.trialDays, pkg: null };
  const monthly = { id: 'monthly' as const, price: formatMoney(p.amounts.monthly, p), pkg: null };
  return leadPlanOf(p) === 'monthly' ? [monthly, yearly] : [yearly, monthly];
}

/** Returns true when the user ends up premium. Cancelling returns false without throwing. */
export async function buyPlan(plan: Plan, opts?: { pix?: boolean; returnPath?: string }): Promise<boolean> {
  // Brazil web never starts a card-only subscription from the paywall.
  const brazilPass = market.id === 'pt-BR';
  const webPlan = brazilPass || opts?.pix ? (plan.id === 'yearly' ? 'pass_year' : 'pass_month') : plan.id;
  await startCheckout(webPlan, opts?.returnPath ?? '/paywall');
  return false; // the page navigates to Stripe; premium is confirmed on return
}

export async function getProductPrices(ids: string[]): Promise<Record<string, string>> {
  const p = await getWebPlans();
  return p ? Object.fromEntries(ids.map((id) => [id, formatMoney(p.amounts.special, p)])) : {};
}

/** One-off reading purchase (consumable). */
export async function buyProduct(productId: string, returnPath?: string): Promise<boolean> {
  const sp = market.specials.find((x) => x.productId === productId);
  if (!sp) return false;
  // true = redirecting to Stripe Checkout.
  return (await startCheckout('special', returnPath ?? `/special/${sp.id}`, sp.id)) === true;
}

/** Three special readings, usable on any of them. Web only (Stripe). */
export async function buySpecialBundle(returnPath?: string): Promise<boolean> {
  return (await startCheckout('specials3', returnPath ?? '/')) === true;
}

export async function restore(): Promise<boolean> {
  invalidateWebStatus();
  return !!(await getWebStatus())?.premium;
}
