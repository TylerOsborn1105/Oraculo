// POST /functions/v1/billing — web purchases with Stripe Checkout.
// Body:
//   { action: 'plans', market }                                  → prices to show on the paywall
//   { action: 'offer' }                                           → { eligible } for the welcome price
//   { action: 'checkout', market, plan, specialId?, path, email? } → { url } to redirect to
//   { action: 'confirm', sessionId }                              → records the purchase, returns status
//   { action: 'status' }                                          → { premium, premiumUntil, specials }
//   { action: 'transfer_code' } → { code } · { action: 'transfer_redeem', code } → moves Premium bought in another browser
//   { action: 'portal', path }                                    → { url } of the Stripe customer portal
// Plans: monthly | yearly (card subscription, yearly has a 3-day trial) · pass_month | pass_year (Pix or card,
// one-time, no auto-renew) · yearly_offer | pass_year_offer (welcome price, once per account) ·
// specials3 (3 special readings, any of them) · special (one reading) ·
// reading1 (1 consulta, Pix or card) · readings3 (3 consultas, Pix or card) · questions3 (ask-screen pack).
// yearly_offer and pass_year_offer return 409 offer_used once this account has bought that offer
// or already holds a Premium subscription or pass, current or past.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { stripe, webStatus } from '../_shared/web.ts';
import { grantCheckout, type Plan } from '../_shared/grant.ts';
import { brazilCheckoutPlan } from '../_shared/brazilCheckout.ts';
import { cleanCode, redeemTransfer, transferCode } from '../_shared/transfer.ts';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });


const PRICES: Record<string, { currency: string; locale: string; amounts: Record<Plan, number>; names: Record<Plan, string> }> = {
  'pt-BR': {
    currency: 'brl',
    locale: 'pt-BR',
    amounts: { monthly: 990, yearly: 5990, yearly_offer: 3990, pass_month: 990, pass_year: 5990, pass_year_offer: 3990, special: 490, specials3: 990, questions3: 490, reading1: 490, readings3: 990 },
    names: {
      monthly: 'Dona Cida Premium (mensal)',
      yearly: 'Dona Cida Premium (anual)',
      yearly_offer: 'Dona Cida Premium (anual, oferta de boas-vindas)',
      pass_month: 'Dona Cida Premium: 1 mês',
      pass_year: 'Dona Cida Premium: 1 ano',
      pass_year_offer: 'Dona Cida Premium: 1 ano (oferta de boas-vindas)',
      special: 'Leitura especial',
      specials3: 'Dona Cida: 3 leituras especiais',
      questions3: '3 perguntas para a Dona Cida',
      reading1: 'Dona Cida: 1 leitura',
      readings3: 'Dona Cida: 3 leituras',
    },
  },
  'es-MX': {
    currency: 'mxn',
    locale: 'es-MX',
    // reading1 / readings3 match the Brazil one-time consultas in shape. The Mexico paywall does not offer them.
    amounts: { monthly: 3900, yearly: 23900, yearly_offer: 15900, pass_month: 3900, pass_year: 23900, pass_year_offer: 15900, special: 1900, specials3: 3900, questions3: 1900, reading1: 1900, readings3: 3900 },
    names: {
      monthly: 'Doña Lupe Premium (mensual)',
      yearly: 'Doña Lupe Premium (anual)',
      yearly_offer: 'Doña Lupe Premium (anual, oferta de bienvenida)',
      pass_month: 'Doña Lupe Premium: 1 mes',
      pass_year: 'Doña Lupe Premium: 1 año',
      pass_year_offer: 'Doña Lupe Premium: 1 año (oferta de bienvenida)',
      special: 'Lectura especial',
      specials3: 'Doña Lupe: 3 lecturas especiales',
      questions3: '3 preguntas para Doña Lupe',
      reading1: 'Doña Lupe: 1 lectura',
      readings3: 'Doña Lupe: 3 lecturas',
    },
  },
  // US Spanish speakers, same Doña Lupe site.
  'es-US': {
    currency: 'usd',
    locale: 'es-US',
    amounts: { monthly: 599, yearly: 3499, yearly_offer: 2499, pass_month: 599, pass_year: 3499, pass_year_offer: 2499, special: 299, specials3: 599, questions3: 299, reading1: 299, readings3: 599 },
    names: {
      monthly: 'Doña Lupe Premium (mensual)',
      yearly: 'Doña Lupe Premium (anual)',
      yearly_offer: 'Doña Lupe Premium (anual, oferta de bienvenida)',
      pass_month: 'Doña Lupe Premium: 1 mes',
      pass_year: 'Doña Lupe Premium: 1 año',
      pass_year_offer: 'Doña Lupe Premium: 1 año (oferta de bienvenida)',
      special: 'Lectura especial',
      specials3: 'Doña Lupe: 3 lecturas especiales',
      questions3: '3 preguntas para Doña Lupe',
      reading1: 'Doña Lupe: 1 lectura',
      readings3: 'Doña Lupe: 3 lecturas',
    },
  },
};
// Card-statement suffix: "<account prefix>* DONA CIDA" in Brazil, "* DONA LUPE" in Mexico.
// Latin letters only (Stripe rejects ñ and most punctuation). 5–22 characters.
// One-time payments: sent as payment_intent_data.statement_descriptor_suffix (below).
const DESCRIPTOR: Record<string, string> = { 'pt-BR': 'DONA CIDA', 'es-MX': 'DONA LUPE', 'es-US': 'DONA LUPE' };
// Doña Lupe subscriptions (Mexico and the US; the price currency is set per session): Stripe prints a subscription charge with the statement_descriptor of the saved Product
// (Checkout's price_data.product_data cannot carry one, and a subscription has no payment_intent_data).
// These three live-mode Products are named "Doña Lupe Premium ..." with statement_descriptor DONA LUPE and
// metadata market=es-MX. Brazil is not listed here, so its session is built exactly as before.
// If Stripe ever rejects one of these ids, the session falls back to an inline product (name only).
const MX_SUB_PRODUCTS: Partial<Record<Plan, string>> = {
  monthly: 'prod_VmlIZXfvKdG4cy',
  yearly: 'prod_VmlI3iVZUq22dq',
  yearly_offer: 'prod_VmlIgOwpSzRTUu',
};
const TRIAL_DAYS = 3;
const FALLBACK_ORIGIN: Record<string, string> = { 'pt-BR': 'https://donacida.app', 'es-MX': 'https://donalupe.app', 'es-US': 'https://donalupe.app' };

/** Checkout and portal redirects may only return to our own sites, previews, or local dev. */
function allowedOrigin(raw: string, market: string): string {
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase();
    const local = host === 'localhost' || host === '127.0.0.1';
    const allowed = host === 'donacida.app' || host === 'www.donacida.app'
      || host === 'donalupe.app' || host === 'www.donalupe.app'
      || host.endsWith('.vercel.app')
      || local;
    if (allowed && (u.protocol === 'https:' || (u.protocol === 'http:' && local))) {
      return `${u.protocol}//${u.host}`;
    }
  } catch {
    /* fall through to the market site */
  }
  return FALLBACK_ORIGIN[market] ?? FALLBACK_ORIGIN['pt-BR'];
}
// Pix only exists for BRL; other markets get cards.
const methodsFor = (currency: string) => (currency === 'brl' ? ['pix', 'card'] : ['card']);
const OFFER_PLANS: Plan[] = ['yearly_offer', 'pass_year_offer'];
const PREMIUM_PLANS: Plan[] = ['monthly', 'yearly', 'yearly_offer', 'pass_month', 'pass_year', 'pass_year_offer'];

/** True when this account already bought the welcome offer or has (had) Premium. null if the check failed. */
async function offerBlocked(userId: string): Promise<boolean | null> {
  const [buys, ent, ledger] = await Promise.all([
    supabase.from('web_purchases').select('session_id').eq('user_id', userId).in('plan', PREMIUM_PLANS).limit(1),
    supabase.from('web_entitlements').select('premium_until, stripe_subscription').eq('user_id', userId).maybeSingle(),
    supabase.from('stripe_ledger').select('id').eq('user_id', userId).in('kind', ['payment', 'renewal']).in('plan', PREMIUM_PLANS).limit(1),
  ]);
  if (buys.error || ent.error || ledger.error) return null;
  if (buys.data?.length) return true;
  if (ent.data?.premium_until || ent.data?.stripe_subscription) return true;
  if (ledger.data?.length) return true;
  return false;
}

/** One row per account: the offer was shown, or they took it. Analytics only; the purchase rows are the gate. */
async function noteOffer(userId: string, name: 'offer_shown' | 'offer_claimed', market: string, plan?: string) {
  const { data } = await supabase.from('events').select('id').eq('user_id', userId).eq('name', name).limit(1);
  if (data?.length) return;
  await supabase.from('events').insert({ user_id: userId, name, props: plan ? { plan } : {}, market });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const jwt = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const { data: auth } = await supabase.auth.getUser(jwt);
  const user = auth?.user;
  if (!user) return json({ error: 'auth' }, 401);

  let body: { action?: string; market?: string; plan?: Plan; specialId?: string; path?: string; email?: string; sessionId?: string; code?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const market = PRICES[body.market ?? 'pt-BR'] ? body.market ?? 'pt-BR' : 'pt-BR';
  const P = PRICES[market];

  try {
    if (body.action === 'plans') {
      return json({ currency: P.currency, locale: P.locale, amounts: P.amounts, trialDays: TRIAL_DAYS, pix: P.currency === 'brl' });
    }

    if (body.action === 'offer') {
      const blocked = await offerBlocked(user.id);
      if (blocked === null) return json({ error: 'generic' }, 500);
      if (!blocked) await noteOffer(user.id, 'offer_shown', market);
      return json({ eligible: !blocked });
    }

    if (body.action === 'status') return json(await webStatus(supabase, user.id));

    // Bought in Instagram's browser, now in Safari or the home-screen app: the private code moves her Premium.
    if (body.action === 'transfer_code') return json({ code: await transferCode(supabase, user.id) });
    if (body.action === 'transfer_redeem') {
      const code = cleanCode(body.code);
      if (!code) return json({ error: 'bad_code' }, 400);
      const r = await redeemTransfer(supabase, user.id, code);
      return r === 'ok' ? json({ ok: true, ...(await webStatus(supabase, user.id)) }) : json({ error: r }, r === 'rate' ? 429 : 400);
    }

    // Stripe customer portal: cancel, change card, see invoices.
    if (body.action === 'portal') {
      const origin = allowedOrigin(req.headers.get('origin') ?? '', market);
      const { data: ent } = await supabase.from('web_entitlements').select('stripe_customer').eq('user_id', user.id).maybeSingle();
      if (!ent?.stripe_customer) return json({ error: 'no_customer' }, 404);
      const path = (body.path ?? '/').startsWith('/') ? body.path ?? '/' : '/';
      // Brazil keeps the account default portal, origin return URL, and pt-BR locale.
      // Mexico uses the Doña Lupe portal configuration and always returns to donalupe.app.
      const portalParams: Record<string, string> = {
        customer: ent.stripe_customer,
        return_url: `${origin}${path}`,
        locale: market === 'pt-BR' ? 'pt-BR' : 'es-419',
      };
      if (market === 'es-MX' || market === 'es-US') {
        portalParams.configuration = Deno.env.get('STRIPE_PORTAL_CONFIG_MX') || 'bpc_1UozNnCNMzZaNdJnlZF1MGD8';
        portalParams.return_url = 'https://donalupe.app/';
      }
      const portal = await stripe<{ url: string }>('POST', 'billing_portal/sessions', portalParams);
      return json({ url: portal.url });
    }

    if (body.action === 'checkout') {
      let plan = body.plan;
      if (!plan || !(plan in P.amounts)) return json({ error: 'bad_request' }, 400);
      if (market === 'pt-BR') plan = brazilCheckoutPlan(plan);
      if (plan === 'special' && !body.specialId) return json({ error: 'bad_request' }, 400);
      if (OFFER_PLANS.includes(plan)) {
        const blocked = await offerBlocked(user.id);
        if (blocked !== false) return json({ error: 'offer_used' }, 409);
      }
      // Only redirect back to our own sites, Vercel previews, or local dev.
      const origin = allowedOrigin(req.headers.get('origin') ?? '', market);
      const path = (body.path ?? '/').startsWith('/') ? body.path ?? '/' : '/';
      const sep = path.includes('?') ? '&' : '?';
      const isSub = plan === 'monthly' || plan === 'yearly' || plan === 'yearly_offer';
      const metadata = { user_id: user.id, plan, special_id: body.specialId ?? '', market };
      const descriptor = DESCRIPTOR[market] ?? DESCRIPTOR['pt-BR'];
      // Subscriptions have no payment_intent_data. Stripe prints the statement_descriptor of the saved Product
      // on those invoices, so Mexico uses a saved Product (MX_SUB_PRODUCTS). Brazil keeps its inline product.
      const product: { name: string } = { name: P.names[plan] };
      const savedProduct = isSub && (market === 'es-MX' || market === 'es-US') ? MX_SUB_PRODUCTS[plan] : undefined;

      const params = {
        mode: isSub ? 'subscription' : 'payment',
        client_reference_id: user.id,
        customer_email: body.email || undefined,
        locale: market === 'pt-BR' ? 'pt-BR' : 'es-419',
        // Stripe API 2026-09-30+: allowed_payment_method_types (payment_method_types was removed).
        allowed_payment_method_types: isSub ? ['card'] : methodsFor(P.currency),
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: P.currency,
              unit_amount: P.amounts[plan],
              product_data: savedProduct ? undefined : product,
              product: savedProduct,
              recurring: isSub ? { interval: plan === 'monthly' ? 'month' : 'year' } : undefined,
            },
          },
        ],
        subscription_data: isSub ? { metadata, trial_period_days: plan === 'yearly' ? TRIAL_DAYS : undefined } : undefined,
        // Card line reads "<prefix>* DONA CIDA" or "<prefix>* DONA LUPE"; ignored for Pix.
        payment_intent_data: isSub ? undefined : { metadata, statement_descriptor_suffix: descriptor },
        metadata,
        success_url: `${origin}${path}${sep}checkout=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}${path}${sep}checkout=cancel`,
      };
      let session: { url: string; id: string };
      try {
        session = await stripe('POST', 'checkout/sessions', params);
      } catch (e) {
        // Never lose a sale over the bank-statement label (or a saved Mexican Product that Stripe rejects).
        if (!savedProduct && !String(e).includes('statement_descriptor')) throw e;
        const line = params.line_items[0];
        session = await stripe('POST', 'checkout/sessions', {
          ...params,
          line_items: [{ ...line, price_data: { ...line.price_data, product: undefined, product_data: { name: P.names[plan] } } }],
          payment_intent_data: isSub ? undefined : { metadata },
        });
      }
      if (OFFER_PLANS.includes(plan)) await noteOffer(user.id, 'offer_claimed', market, plan);
      return json({ url: session.url });
    }

    if (body.action === 'confirm') {
      if (!body.sessionId?.startsWith('cs_')) return json({ error: 'bad_request' }, 400);
      const s = await stripe<{
        id: string; status: string; payment_status: string; customer: string | null; amount_total: number; currency: string; payment_intent?: string | null;
        metadata: Record<string, string>; customer_details?: { email?: string };
        subscription?: { id: string; status: string; trial_end?: number; current_period_end?: number; items?: { data: { current_period_end?: number }[] } };
      }>('GET', `checkout/sessions/${body.sessionId}`, { expand: ['subscription'] });

      if (s.metadata?.user_id !== user.id) return json({ error: 'not_yours' }, 403);
      if (s.status !== 'complete' || !['paid', 'no_payment_required'].includes(s.payment_status)) {
        return json({ error: 'not_paid', ...(await webStatus(supabase, user.id)) }, 402);
      }
      const plan = s.metadata.plan as Plan;
      await grantCheckout(supabase, s);
      return json({ ok: true, plan, ...(await webStatus(supabase, user.id)) });
    }

    return json({ error: 'bad_request' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: 'generic' }, 500);
  }
});
