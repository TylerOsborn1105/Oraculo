// Turns a paid Stripe Checkout Session into what the buyer gets. Used by billing (on the redirect back)
// and by stripe-sync (hourly sweep, catches anyone who paid and closed the tab). Idempotent on session id.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

export type Plan = 'monthly' | 'yearly' | 'yearly_offer' | 'pass_month' | 'pass_year' | 'pass_year_offer' | 'special' | 'specials3' | 'questions3' | 'reading1' | 'readings3';
export const PASS_DAYS: Partial<Record<Plan, number>> = { pass_month: 31, pass_year: 366, pass_year_offer: 366 };
/** Credits granted by the specials3 pack. Same counter as a streak gift: any special, one each. */
export const SPECIAL_BUNDLE = 3;
/** Bonus questions granted by a one-time pack. reading1 / readings3 are the paywall consultas; questions3 is the ask-screen pack. */
export const QUESTION_CREDITS: Partial<Record<Plan, number>> = { questions3: 3, reading1: 1, readings3: 3 };
export const isSubPlan = (p: string) => p === 'monthly' || p === 'yearly' || p === 'yearly_offer';

/**
 * Currency stored on a ledger row. Stripe sends it on every charge (brl or mxn).
 * If it is missing, Mexico falls back to mxn and every other market stays brl,
 * which is what the original backfill assumed.
 */
export function chargeCurrency(currency: string | null | undefined, market?: string | null): string {
  const c = (currency ?? '').trim();
  if (c) return c;
  return market === 'es-MX' ? 'mxn' : 'brl';
}

export type PaidSession = {
  id: string; customer: string | null; amount_total: number; currency: string; payment_intent?: string | null;
  metadata: Record<string, string>; customer_details?: { email?: string };
  subscription?: { id: string; trial_end?: number; current_period_end?: number; items?: { data: { current_period_end?: number }[] } } | null;
};

/** Records the purchase and grants it. Returns true the first time, false if already recorded. */
export async function grantCheckout(db: SupabaseClient, s: PaidSession): Promise<boolean> {
  const userId = s.metadata?.user_id;
  const plan = s.metadata?.plan as Plan;
  if (!userId || !plan) return false;

  const { error: dup } = await db.from('web_purchases').insert({
    session_id: s.id, user_id: userId, plan, special_id: s.metadata.special_id || null, amount: s.amount_total, currency: chargeCurrency(s.currency, s.metadata?.market),
  });
  // Money ledger (creator payouts). Same id, so the sweep never double counts.
  await db.from('stripe_ledger').upsert({
    id: s.id, user_id: userId, kind: 'payment', plan, amount: s.amount_total ?? 0, currency: chargeCurrency(s.currency, s.metadata?.market),
    stripe_customer: s.customer, payment_intent: s.payment_intent ?? null,
  }, { onConflict: 'id', ignoreDuplicates: true });
  if (dup) return false;

  const email = s.customer_details?.email ?? null;
  if (isSubPlan(plan) && s.subscription) {
    const sub = s.subscription;
    const end = sub.trial_end ?? sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
    await db.from('web_entitlements').upsert({
      user_id: userId, email, stripe_customer: s.customer, stripe_subscription: sub.id,
      premium_until: end ? new Date(end * 1000).toISOString() : null, updated_at: new Date().toISOString(),
    });
  }
  if (PASS_DAYS[plan]) {
    const { data: ent } = await db.from('web_entitlements').select('premium_until').eq('user_id', userId).maybeSingle();
    const base = Math.max(Date.now(), ent?.premium_until ? new Date(ent.premium_until).getTime() : 0);
    await db.from('web_entitlements').upsert({
      user_id: userId, email, stripe_customer: s.customer,
      premium_until: new Date(base + PASS_DAYS[plan]! * 86400000).toISOString(), updated_at: new Date().toISOString(),
    });
  }
  const credits = QUESTION_CREDITS[plan];
  if (credits) await addQuestionCredits(db, userId, credits, s.metadata?.market);
  if (plan === 'specials3') {
    const { data: prof } = await db.from('profiles').select('gift_specials').eq('user_id', userId).maybeSingle();
    if (prof) {
      await db.from('profiles').update({ gift_specials: (prof.gift_specials ?? 0) + SPECIAL_BUNDLE }).eq('user_id', userId);
    } else {
      const market = s.metadata.market === 'es-MX' ? 'es-MX' : 'pt-BR';
      const { error } = await db.from('profiles').insert({ user_id: userId, market, gift_specials: SPECIAL_BUNDLE });
      if (error) {
        const { data: again } = await db.from('profiles').select('gift_specials').eq('user_id', userId).maybeSingle();
        await db.from('profiles').update({ gift_specials: (again?.gift_specials ?? 0) + SPECIAL_BUNDLE }).eq('user_id', userId);
      }
    }
  }
  return true;
}

/** Adds question credits. Inserts the profile if the buyer has none yet, then retries the update if that insert lost a race. */
async function addQuestionCredits(db: SupabaseClient, userId: string, n: number, market?: string | null) {
  const { data: prof } = await db.from('profiles').select('bonus_questions').eq('user_id', userId).maybeSingle();
  if (prof) {
    await db.from('profiles').update({ bonus_questions: (prof.bonus_questions ?? 0) + n }).eq('user_id', userId);
    return;
  }
  const rowMarket = market === 'es-MX' ? 'es-MX' : 'pt-BR';
  const { error } = await db.from('profiles').insert({ user_id: userId, market: rowMarket, bonus_questions: n });
  if (error) {
    const { data: again } = await db.from('profiles').select('bonus_questions').eq('user_id', userId).maybeSingle();
    await db.from('profiles').update({ bonus_questions: (again?.bonus_questions ?? 0) + n }).eq('user_id', userId);
  }
}
