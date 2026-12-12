// POST /functions/v1/stripe-sync — called every 30 min by pg_cron (header x-cron-key). No webhook, no
// extra secret: it reads Stripe's event log with the existing key and writes the money ledger.
//   checkout.session.completed / async_payment_succeeded → grants anything a buyer paid for but never
//     confirmed (closed the tab), and records the payment
//   invoice.paid (renewals, incl. a yearly trial turning paid) → ledger 'renewal', extends Premium
//   charge.refunded → ledger 'refund' (negative), so creator payouts are net of refunds; a full refund also
//     takes back what was bought (pass days, question pack, or the subscription: cancelled, Premium ends now)
//   charge.dispute.funds_withdrawn / closed(lost) → ledger 'dispute' (negative, the chargeback)
//   charge.dispute.funds_reinstated / closed(won) → ledger 'dispute_reversal' (positive, appended; the withdrawal row is never edited)
// After the events, fills Stripe's fee on each payment, so creator payouts are 30% of true net.
// Stripe keeps events for 30 days; the cursor lives in push_config.stripe_cursor.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { stripe } from '../_shared/web.ts';
import { chargeCurrency, grantCheckout, isSubPlan, PASS_DAYS, QUESTION_CREDITS, SPECIAL_BUNDLE, type PaidSession, type Plan } from '../_shared/grant.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
const TYPES = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'invoice.paid', 'charge.refunded',
  'charge.dispute.funds_withdrawn', 'charge.dispute.funds_reinstated', 'charge.dispute.closed'];

type Ev = { id: string; type: string; created: number; data: { object: Record<string, any> } };

async function cfg(key: string) {
  const { data } = await db.from('push_config').select('value').eq('key', key).maybeSingle();
  return data?.value as string | undefined;
}

async function userByCustomer(customer?: string | null): Promise<string | null> {
  if (!customer) return null;
  const { data } = await db.from('web_entitlements').select('user_id').eq('stripe_customer', customer).limit(1).maybeSingle();
  if (data?.user_id) return data.user_id;
  const { data: l } = await db.from('stripe_ledger').select('user_id').eq('stripe_customer', customer).not('user_id', 'is', null).limit(1).maybeSingle();
  return l?.user_id ?? null;
}

/** A full refund (7-day right of withdrawal) ends what it paid for. Special readings are left alone (R$4,90). */
async function revoke(userId: string, paymentIntent: string | null, customer: string | null) {
  // The purchase may have been restored onto another account: find it by Stripe customer too.
  const entOf = () => db.from('web_entitlements').select('user_id, premium_until, stripe_subscription')
    .or(customer ? `user_id.eq.${userId},stripe_customer.eq.${customer}` : `user_id.eq.${userId}`)
    .not('premium_until', 'is', null).order('premium_until', { ascending: false }).limit(1).maybeSingle();
  let plan: Plan | null = null;
  if (paymentIntent) {
    const { data } = await db.from('stripe_ledger').select('plan').eq('payment_intent', paymentIntent)
      .in('kind', ['payment', 'renewal']).not('plan', 'is', null).limit(1).maybeSingle();
    plan = (data?.plan as Plan) ?? null;
  }
  const now = new Date().toISOString();
  if (plan && PASS_DAYS[plan]) {
    const { data: ent } = await entOf();
    if (!ent?.premium_until) return;
    const until = Math.max(Date.now(), new Date(ent.premium_until).getTime() - PASS_DAYS[plan]! * 86400000);
    await db.from('web_entitlements').update({ premium_until: new Date(until).toISOString(), updated_at: now }).eq('user_id', ent.user_id);
    return;
  }
  const credits = plan ? QUESTION_CREDITS[plan] : undefined;
  if (credits) {
    const { data: p } = await db.from('profiles').select('bonus_questions').eq('user_id', userId).maybeSingle();
    await db.from('profiles').update({ bonus_questions: Math.max(0, (p?.bonus_questions ?? 0) - credits) }).eq('user_id', userId);
    return;
  }
  if (plan === 'specials3') {
    const { data: p } = await db.from('profiles').select('gift_specials').eq('user_id', userId).maybeSingle();
    await db.from('profiles').update({ gift_specials: Math.max(0, (p?.gift_specials ?? 0) - SPECIAL_BUNDLE) }).eq('user_id', userId);
    return;
  }
  if (plan && !isSubPlan(plan)) return;
  // A subscription charge (the first one isn't in the ledger by payment intent): cancel it and end Premium now.
  const { data: ent } = await entOf();
  if (!ent?.stripe_subscription) return;
  try {
    await stripe('DELETE', `subscriptions/${ent.stripe_subscription}`);
  } catch (e) {
    console.error('refund: cancel subscription failed', e); // already cancelled, most likely
  }
  await db.from('web_entitlements').update({ premium_until: now, updated_at: now }).eq('user_id', ent.user_id);
}

type BalanceTx = { fee: number; currency?: string; exchange_rate: number | null };
type Charge = {
  id: string; amount: number; currency: string; paid: boolean; created: number;
  balance_transaction?: BalanceTx | string | null;
};

/** Stripe's fee comes in the settlement currency (CAD). Stripe's exchange_rate is "charge currency x rate = settlement
 *  currency", so fee / rate is the fee in what the buyer paid (BRL or MXN). Unknown rate on a converted fee: null (never guess). */
function feeInChargeCurrency(bt: BalanceTx, chargeCurrency: string): number | null {
  if (bt.currency && bt.currency === chargeCurrency) return bt.fee;
  if (!bt.exchange_rate) return bt.currency ? null : bt.fee;
  return Math.round(bt.fee / bt.exchange_rate);
}

/** Stripe's fee for one ledger row, in the charge currency (the account settles in CAD). null = not known yet. */
async function feeFor(row: { id: string; amount: number; currency: string; payment_intent: string | null; stripe_customer: string | null; at: string }) {
  let charges: Charge[] = [];
  if (row.payment_intent) {
    charges = (await stripe<{ data: Charge[] }>('GET', 'charges', { payment_intent: row.payment_intent, expand: ['data.balance_transaction'] })).data;
  } else if (row.id.startsWith('cs_')) {
    // One-time checkout rows: the session knows its payment. A session from an older Stripe account returns 404:
    // don't let that stop the customer-charge fallback below.
    try {
      const s = await stripe<{ payment_intent?: { latest_charge?: Charge | null } | null }>('GET', `checkout/sessions/${row.id}`, {
        expand: ['payment_intent.latest_charge.balance_transaction'],
      });
      const c = s.payment_intent?.latest_charge;
      if (c) charges = [c];
    } catch (e) {
      console.error('stripe-sync fee: checkout session lookup failed', row.id, e);
    }
  }
  if (!charges.length && row.stripe_customer) {
    // Subscription charges aren't stored by payment intent: match amount and time on the customer's charges.
    const t = new Date(row.at).getTime() / 1000;
    charges = (await stripe<{ data: Charge[] }>('GET', 'charges', { customer: row.stripe_customer, limit: 20, expand: ['data.balance_transaction'] })).data
      .filter((c) => c.amount === row.amount && c.currency === row.currency)
      .sort((a, b) => Math.abs(a.created - t) - Math.abs(b.created - t));
  }
  const ch = charges.find((c) => c.paid);
  const bt = ch?.balance_transaction;
  if (!ch || !bt || typeof bt === 'string') return null;
  return feeInChargeCurrency(bt, ch.currency);
}

async function fillFees() {
  const { data: rows } = await db.from('stripe_ledger').select('id, amount, currency, payment_intent, stripe_customer, at')
    .in('kind', ['payment', 'renewal']).is('fee', null).lt('at', new Date(Date.now() - 10 * 60000).toISOString()).limit(40);
  let filled = 0;
  for (const row of rows ?? []) {
    try {
      const fee = row.amount > 0 ? await feeFor(row) : 0;
      if (fee === null) continue;
      await db.from('stripe_ledger').update({ fee }).eq('id', row.id);
      filled++;
    } catch (e) {
      console.error('stripe-sync fee', row.id, e);
    }
  }
  return filled;
}

async function handle(ev: Ev) {
  const o = ev.data.object;
  const at = new Date(ev.created * 1000).toISOString();

  if (ev.type.startsWith('checkout.session')) {
    if (!['paid', 'no_payment_required'].includes(o.payment_status)) return 'unpaid';
    const s = await stripe<PaidSession>('GET', `checkout/sessions/${o.id}`, { expand: ['subscription'] });
    return (await grantCheckout(db, s)) ? 'granted' : 'known';
  }

  if (ev.type === 'invoice.paid') {
    // The first invoice of a subscription is already counted by its checkout session.
    if (o.billing_reason === 'subscription_create' || !o.amount_paid) return 'skip';
    const det = o.parent?.subscription_details ?? o.subscription_details ?? {};
    const subId: string | undefined = det.subscription ?? o.subscription ?? undefined;
    const userId = det.metadata?.user_id || (await userByCustomer(o.customer));
    await db.from('stripe_ledger').upsert({
      id: o.id, user_id: userId, kind: 'renewal', plan: det.metadata?.plan ?? null, amount: o.amount_paid, currency: chargeCurrency(o.currency, det.metadata?.market),
      stripe_customer: o.customer, payment_intent: o.payment_intent ?? null, at,
    }, { onConflict: 'id' });
    // Extend Premium to the end of the period just paid for.
    const end = Math.max(0, ...((o.lines?.data ?? []) as { period?: { end?: number } }[]).map((l) => l.period?.end ?? 0));
    // Match by subscription first: a restored purchase lives on a different account than the one that paid.
    if (end && (subId || userId)) {
      const upd = { premium_until: new Date(end * 1000).toISOString(), stripe_subscription: subId, updated_at: new Date().toISOString() };
      const { data: moved } = subId
        ? await db.from('web_entitlements').update(upd).eq('stripe_subscription', subId).select('user_id')
        : { data: null };
      if (!moved?.length && userId) await db.from('web_entitlements').update(upd).eq('user_id', userId);
    }
    return 'renewal';
  }

  if (ev.type === 'charge.refunded') {
    let userId: string | null = null;
    if (o.payment_intent) {
      const { data } = await db.from('stripe_ledger').select('user_id').eq('payment_intent', o.payment_intent).not('user_id', 'is', null).limit(1).maybeSingle();
      userId = data?.user_id ?? null;
      if (!userId) {
        try {
          const pi = await stripe<{ metadata?: Record<string, string> }>('GET', `payment_intents/${o.payment_intent}`);
          userId = pi.metadata?.user_id || null;
        } catch { /* fall through */ }
      }
    }
    userId ??= await userByCustomer(o.customer);
    const id = `refund_${o.id}`;
    const { data: before } = await db.from('stripe_ledger').select('amount').eq('id', id).maybeSingle();
    // amount_refunded is cumulative, so one row per charge, overwritten on each partial refund.
    await db.from('stripe_ledger').upsert({
      id, user_id: userId, kind: 'refund', amount: -Number(o.amount_refunded ?? 0), currency: chargeCurrency(o.currency, null),
      stripe_customer: o.customer, payment_intent: o.payment_intent ?? null, at,
    }, { onConflict: 'id' });
    // Events overlap between runs: take the purchase back only the first time we see the full refund.
    const firstFull = o.refunded === true && Number(before?.amount ?? 0) !== -Number(o.amount_refunded ?? 0);
    if (userId && firstFull) await revoke(userId, o.payment_intent ?? null, o.customer ?? null);
    return 'refund';
  }

  if (ev.type.startsWith('charge.dispute.')) {
    // o is the dispute. Find the buyer through the charge (payment intent first, then Stripe customer).
    let pi: string | null = o.payment_intent ?? null;
    let customer: string | null = null;
    try {
      const ch = await stripe<{ customer?: string | null; payment_intent?: string | null }>('GET', `charges/${o.charge}`);
      customer = ch.customer ?? null;
      pi ??= ch.payment_intent ?? null;
    } catch (e) {
      console.error('dispute: charge lookup failed', o.id, e);
    }
    let userId: string | null = null;
    if (pi) {
      const { data } = await db.from('stripe_ledger').select('user_id').eq('payment_intent', pi).not('user_id', 'is', null).limit(1).maybeSingle();
      userId = data?.user_id ?? null;
      if (!userId) {
        try {
          const p = await stripe<{ metadata?: Record<string, string> }>('GET', `payment_intents/${pi}`);
          userId = p.metadata?.user_id || null;
        } catch { /* fall through */ }
      }
    }
    userId ??= await userByCustomer(customer);
    const amount = Number(o.amount ?? 0);
    const wid = `dispute_${o.id}`;
    const base = { user_id: userId, currency: chargeCurrency(o.currency, null), stripe_customer: customer, payment_intent: pi, at };

    // A lost dispute keeps the money withdrawn; the withdrawal row is written once (the id makes repeats harmless).
    const withdraw = () => db.from('stripe_ledger').upsert({ id: wid, kind: 'dispute', amount: -amount, ...base }, { onConflict: 'id', ignoreDuplicates: true });
    if (ev.type === 'charge.dispute.funds_withdrawn' || (ev.type === 'charge.dispute.closed' && o.status === 'lost')) {
      await withdraw();
      return 'dispute';
    }
    // Won: give the money back with a NEW positive row, only if we recorded the withdrawal.
    if (ev.type === 'charge.dispute.funds_reinstated' || (ev.type === 'charge.dispute.closed' && o.status === 'won')) {
      const { data: w } = await db.from('stripe_ledger').select('amount').eq('id', wid).maybeSingle();
      if (!w) return 'dispute_skip';
      await db.from('stripe_ledger').upsert({ id: `dispute_reversal_${o.id}`, kind: 'dispute_reversal', amount: -Number(w.amount), ...base },
        { onConflict: 'id', ignoreDuplicates: true });
      return 'dispute_won';
    }
    return 'ignored';
  }
  return 'ignored';
}

Deno.serve(async (req) => {
  const key = req.headers.get('x-cron-key') ?? '';
  if (!key || key !== (await cfg('cron_key'))) return json({ error: 'auth' }, 401);

  // Overlap by 10 minutes: events can arrive slightly out of order; every write is idempotent.
  const startedAt = Math.floor(Date.now() / 1000);
  const since = Math.max(Number(await cfg('stripe_cursor') ?? 0) - 600, Math.floor(Date.now() / 1000) - 29 * 86400);
  const events: Ev[] = [];
  let after: string | undefined;
  let complete = false; // true only if we read every event up to now
  for (let page = 0; page < 20; page++) {
    const res = await stripe<{ data: Ev[]; has_more: boolean }>('GET', 'events', {
      types: TYPES, created: { gte: since }, limit: 100, starting_after: after,
    });
    events.push(...res.data);
    if (!res.has_more || !res.data.length) { complete = true; break; }
    after = res.data[res.data.length - 1].id;
  }
  events.sort((a, b) => a.created - b.created);

  const out: Record<string, number> = {};
  let newest = since + 600;
  for (const ev of events) {
    try {
      const r = await handle(ev);
      out[r] = (out[r] ?? 0) + 1;
      newest = Math.max(newest, ev.created);
    } catch (e) {
      console.error('stripe-sync', ev.id, ev.type, e);
      out.error = (out.error ?? 0) + 1;
      complete = false;
      break; // keep the cursor before the failure; retried next run
    }
  }
  // Nothing went wrong and we saw everything: move the cursor up to when this run started (events are never
  // missed: the next run still re-reads the last 10 minutes), so a quiet day doesn't leave it stuck.
  if (complete) newest = Math.max(newest, startedAt);
  await db.from('push_config').upsert({ key: 'stripe_cursor', value: String(newest) }, { onConflict: 'key' });
  const fees = await fillFees();
  return json({ events: events.length, ...out, fees });
});
