// POST /functions/v1/billing — web purchases with Stripe Checkout.
// Body:
//   { action: 'plans', market }                                  → prices to show on the paywall
//   { action: 'checkout', market, plan, specialId?, path, email? } → { url } to redirect to
//   { action: 'confirm', sessionId }                              → records the purchase, returns status
//   { action: 'status' }                                          → { premium, premiumUntil, specials }
//   { action: 'portal', path }                                    → { url } of the Stripe customer portal
// Plans: monthly | yearly (card subscription, yearly has a 3-day trial) · pass_month | pass_year (Pix or card,
// one-time, no auto-renew) · special (one reading).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { stripe, webStatus } from '../_shared/web.ts';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });

type Plan = 'monthly' | 'yearly' | 'yearly_offer' | 'pass_month' | 'pass_year' | 'pass_year_offer' | 'special' | 'questions3';

const PRICES: Record<string, { currency: string; locale: string; amounts: Record<Plan, number>; names: Record<Plan, string> }> = {
  'pt-BR': {
    currency: 'brl',
    locale: 'pt-BR',
    amounts: { monthly: 990, yearly: 5990, yearly_offer: 3990, pass_month: 990, pass_year: 5990, pass_year_offer: 3990, special: 490, questions3: 490 },
    names: {
      monthly: 'Dona Cida Premium (mensal)',
      yearly: 'Dona Cida Premium (anual)',
      yearly_offer: 'Dona Cida Premium (anual, oferta de boas-vindas)',
      pass_month: 'Dona Cida Premium: 1 mês',
      pass_year: 'Dona Cida Premium: 1 ano',
      pass_year_offer: 'Dona Cida Premium: 1 ano (oferta de boas-vindas)',
      special: 'Leitura especial',
      questions3: '3 perguntas para a Dona Cida',
    },
  },
  'es-MX': {
    currency: 'mxn',
    locale: 'es-MX',
    amounts: { monthly: 3900, yearly: 23900, yearly_offer: 15900, pass_month: 3900, pass_year: 23900, pass_year_offer: 15900, special: 1900, questions3: 1900 },
    names: {
      monthly: 'Doña Lupe Premium (mensual)',
      yearly: 'Doña Lupe Premium (anual)',
      yearly_offer: 'Doña Lupe Premium (anual, oferta de bienvenida)',
      pass_month: 'Doña Lupe Premium: 1 mes',
      pass_year: 'Doña Lupe Premium: 1 año',
      pass_year_offer: 'Doña Lupe Premium: 1 año (oferta de bienvenida)',
      special: 'Lectura especial',
      questions3: '3 preguntas para Doña Lupe',
    },
  },
};
const DESCRIPTOR = 'DONA CIDA';
const TRIAL_DAYS = 3;
const PASS_DAYS: Partial<Record<Plan, number>> = { pass_month: 31, pass_year: 366, pass_year_offer: 366 };
// Pix only exists for BRL; other markets get cards.
const methodsFor = (currency: string) => (currency === 'brl' ? ['pix', 'card'] : ['card']);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const jwt = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const { data: auth } = await supabase.auth.getUser(jwt);
  const user = auth?.user;
  if (!user) return json({ error: 'auth' }, 401);

  let body: { action?: string; market?: string; plan?: Plan; specialId?: string; path?: string; email?: string; sessionId?: string };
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

    if (body.action === 'status') return json(await webStatus(supabase, user.id));

    // Stripe customer portal: cancel, change card, see invoices.
    if (body.action === 'portal') {
      const origin = req.headers.get('origin') ?? '';
      if (!/^https?:\/\//.test(origin)) return json({ error: 'bad_origin' }, 400);
      const { data: ent } = await supabase.from('web_entitlements').select('stripe_customer').eq('user_id', user.id).maybeSingle();
      if (!ent?.stripe_customer) return json({ error: 'no_customer' }, 404);
      const path = (body.path ?? '/').startsWith('/') ? body.path ?? '/' : '/';
      const portal = await stripe<{ url: string }>('POST', 'billing_portal/sessions', {
        customer: ent.stripe_customer, return_url: `${origin}${path}`, locale: market === 'pt-BR' ? 'pt-BR' : 'es-419',
      });
      return json({ url: portal.url });
    }

    if (body.action === 'checkout') {
      const plan = body.plan;
      if (!plan || !(plan in P.amounts)) return json({ error: 'bad_request' }, 400);
      if (plan === 'special' && !body.specialId) return json({ error: 'bad_request' }, 400);
      // Only redirect back to the site that called us.
      const origin = req.headers.get('origin') ?? '';
      if (!/^https?:\/\//.test(origin)) return json({ error: 'bad_origin' }, 400);
      const path = (body.path ?? '/').startsWith('/') ? body.path ?? '/' : '/';
      const sep = path.includes('?') ? '&' : '?';
      const isSub = plan === 'monthly' || plan === 'yearly' || plan === 'yearly_offer';
      const metadata = { user_id: user.id, plan, special_id: body.specialId ?? '', market };

      const params = {
        mode: isSub ? 'subscription' : 'payment',
        client_reference_id: user.id,
        customer_email: body.email || undefined,
        locale: market === 'pt-BR' ? 'pt-BR' : 'es-419',
        payment_method_types: isSub ? ['card'] : methodsFor(P.currency),
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: P.currency,
              unit_amount: P.amounts[plan],
              product_data: { name: P.names[plan] },
              recurring: isSub ? { interval: plan === 'monthly' ? 'month' : 'year' } : undefined,
            },
          },
        ],
        subscription_data: isSub ? { metadata, trial_period_days: plan === 'yearly' ? TRIAL_DAYS : undefined } : undefined,
        // Card line reads "<prefix>* DONA CIDA"; ignored for Pix.
        payment_intent_data: isSub ? undefined : { metadata, statement_descriptor_suffix: DESCRIPTOR },
        metadata,
        success_url: `${origin}${path}${sep}checkout=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}${path}${sep}checkout=cancel`,
      };
      let session: { url: string; id: string };
      try {
        session = await stripe('POST', 'checkout/sessions', params);
      } catch (e) {
        // Never lose a sale over the bank-statement label.
        if (!String(e).includes('statement_descriptor') || isSub) throw e;
        session = await stripe('POST', 'checkout/sessions', { ...params, payment_intent_data: { metadata } });
      }
      return json({ url: session.url });
    }

    if (body.action === 'confirm') {
      if (!body.sessionId?.startsWith('cs_')) return json({ error: 'bad_request' }, 400);
      const s = await stripe<{
        id: string; status: string; payment_status: string; customer: string | null; amount_total: number; currency: string;
        metadata: Record<string, string>; customer_details?: { email?: string };
        subscription?: { id: string; status: string; trial_end?: number; current_period_end?: number; items?: { data: { current_period_end?: number }[] } };
      }>('GET', `checkout/sessions/${body.sessionId}`, { expand: ['subscription'] });

      if (s.metadata?.user_id !== user.id) return json({ error: 'not_yours' }, 403);
      if (s.status !== 'complete' || !['paid', 'no_payment_required'].includes(s.payment_status)) {
        return json({ error: 'not_paid', ...(await webStatus(supabase, user.id)) }, 402);
      }
      const plan = s.metadata.plan as Plan;

      // Idempotent: the session id is the primary key, so a repeat confirm changes nothing.
      const { error: dup } = await supabase.from('web_purchases').insert({
        session_id: s.id, user_id: user.id, plan, special_id: s.metadata.special_id || null, amount: s.amount_total, currency: s.currency,
      });
      const firstTime = !dup;

      if (firstTime && (plan === 'monthly' || plan === 'yearly' || plan === 'yearly_offer') && s.subscription) {
        const sub = s.subscription;
        const end = sub.trial_end ?? sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
        await supabase.from('web_entitlements').upsert({
          user_id: user.id, email: s.customer_details?.email ?? null, stripe_customer: s.customer, stripe_subscription: sub.id,
          premium_until: end ? new Date(end * 1000).toISOString() : null, updated_at: new Date().toISOString(),
        });
      }
      if (firstTime && PASS_DAYS[plan]) {
        const { data: ent } = await supabase.from('web_entitlements').select('premium_until').eq('user_id', user.id).maybeSingle();
        const base = Math.max(Date.now(), ent?.premium_until ? new Date(ent.premium_until).getTime() : 0);
        await supabase.from('web_entitlements').upsert({
          user_id: user.id, email: s.customer_details?.email ?? null, stripe_customer: s.customer,
          premium_until: new Date(base + PASS_DAYS[plan]! * 86400000).toISOString(), updated_at: new Date().toISOString(),
        });
      }
      // Question pack: three extra questions on top of the free one.
      if (firstTime && plan === 'questions3') {
        const { data: prof } = await supabase.from('profiles').select('bonus_questions').eq('user_id', user.id).maybeSingle();
        await supabase.from('profiles').update({ bonus_questions: (prof?.bonus_questions ?? 0) + 3 }).eq('user_id', user.id);
      }
      return json({ ok: true, plan, ...(await webStatus(supabase, user.id)) });
    }

    return json({ error: 'bad_request' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: 'generic' }, 500);
  }
});
