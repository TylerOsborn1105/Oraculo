// Brazil new-user price cohort. The server decides; the client never does.
// v1 = today's prices. v2_2027 = the 2027 test prices, only for new Brazil users
// created while the switch (or the preview QA override) is on.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

export const COHORT_V1 = 'v1';
export const COHORT_V2 = 'v2_2027';
export type PriceCohort = typeof COHORT_V1 | typeof COHORT_V2;

const SWITCH_KEY = 'price_test_br_v2';
const QA_KEY = 'price_test_br_v2_qa';
const QA_ON_AT_KEY = 'price_test_br_v2_qa_on_at';

export type PriceTestFlags = {
  switchOn: boolean;
  qaOn: boolean;
  qaOnAt: string | null;
};

function flagOn(value: string | null | undefined): boolean {
  return ['on', '1', 'true'].includes((value ?? '').trim().toLowerCase());
}

export function isPriceCohort(value: unknown): value is PriceCohort {
  return value === COHORT_V1 || value === COHORT_V2;
}

export function cohortOf(value: unknown): PriceCohort {
  return value === COHORT_V2 ? COHORT_V2 : COHORT_V1;
}

/** Vercel preview hosts only. Production donacida.app / donalupe.app never match. */
export function isPreviewOrigin(req: Request): boolean {
  const raw = req.headers.get('origin') || req.headers.get('referer') || '';
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return host.endsWith('.vercel.app');
  } catch {
    return false;
  }
}

export async function loadPriceTestFlags(db: SupabaseClient): Promise<PriceTestFlags> {
  const { data } = await db.from('push_config').select('key, value').in('key', [SWITCH_KEY, QA_KEY, QA_ON_AT_KEY]);
  const map = new Map((data ?? []).map((row: { key: string; value: string }) => [row.key, row.value]));
  return {
    switchOn: flagOn(map.get(SWITCH_KEY)),
    qaOn: flagOn(map.get(QA_KEY)),
    qaOnAt: map.get(QA_ON_AT_KEY) ?? null,
  };
}

export function leadPlanFor(market: string, cohort: PriceCohort): 'monthly' | 'yearly' {
  return market === 'pt-BR' && cohort === COHORT_V2 ? 'monthly' : 'yearly';
}

type ProfileRow = {
  user_id: string;
  market: string | null;
  price_cohort: string | null;
  created_at: string | null;
  invited_by: string | null;
  ref: string | null;
};

async function promisedOldPrice(db: SupabaseClient, userId: string): Promise<boolean> {
  const [offer, checkout, buys] = await Promise.all([
    db.from('events').select('id').eq('user_id', userId).in('name', ['offer_shown', 'offer_view', 'checkout_start']).limit(1),
    db.from('web_purchases').select('session_id').eq('user_id', userId).limit(1),
    db.from('stripe_ledger').select('id').eq('user_id', userId).limit(1),
  ]);
  return !!(offer.data?.length || checkout.data?.length || buys.data?.length);
}

function qaEligible(flags: PriceTestFlags, preview: boolean, createdAt: string | null): boolean {
  if (!flags.qaOn || !preview || !flags.qaOnAt || !createdAt) return false;
  const created = Date.parse(createdAt);
  const started = Date.parse(flags.qaOnAt);
  return Number.isFinite(created) && Number.isFinite(started) && created >= started;
}

/**
 * Resolve the cohort for this account. Creates a stub profile when billing is
 * the first server touch. Never trusts a cohort or amount from the client.
 * Existing rows stay on whatever was stored (default v1). QA may upgrade a
 * brand-new preview profile that has not been promised a v1 price.
 */
export async function resolvePriceCohort(
  db: SupabaseClient,
  userId: string,
  market: string,
  req: Request,
): Promise<PriceCohort> {
  if (market !== 'pt-BR') return COHORT_V1;

  const flags = await loadPriceTestFlags(db);
  const preview = isPreviewOrigin(req);

  const { data: existing } = await db.from('profiles')
    .select('user_id, market, price_cohort, created_at, invited_by, ref')
    .eq('user_id', userId)
    .maybeSingle();

  if (!existing) {
    const cohort = flags.switchOn || (flags.qaOn && preview) ? COHORT_V2 : COHORT_V1;
    const { error } = await db.from('profiles').insert({
      user_id: userId,
      market: 'pt-BR',
      price_cohort: cohort,
    });
    if (error) {
      const { data: raced } = await db.from('profiles').select('price_cohort, market').eq('user_id', userId).maybeSingle();
      return raced?.market === 'pt-BR' ? cohortOf(raced.price_cohort) : COHORT_V1;
    }
    // Trigger forces v1 while the production switch is off. Re-apply the QA cohort.
    if (cohort === COHORT_V2 && !flags.switchOn) {
      await db.from('profiles').update({ price_cohort: COHORT_V2 }).eq('user_id', userId).eq('price_cohort', COHORT_V1);
    }
    return cohort;
  }

  const row = existing as ProfileRow;
  if ((row.market ?? 'pt-BR') !== 'pt-BR') return COHORT_V1;
  const stored = cohortOf(row.price_cohort);
  if (stored === COHORT_V2) return COHORT_V2;

  if (qaEligible(flags, preview, row.created_at) && !(await promisedOldPrice(db, userId))) {
    await db.from('profiles').update({ price_cohort: COHORT_V2 }).eq('user_id', userId).eq('price_cohort', COHORT_V1);
    return COHORT_V2;
  }
  return COHORT_V1;
}
