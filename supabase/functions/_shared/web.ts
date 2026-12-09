// Web purchases through Stripe Checkout (cards + Pix). No webhooks: the app confirms each
// Checkout Session after the redirect, and subscriptions are re-checked with Stripe when they lapse.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

/** Reads a secret even if it was saved as "Stripe Secret Key", "stripe_secret_key", etc. */
export function secret(canonical: string): string {
  const want = canonical.replace(/[\s_-]/g, '').toLowerCase();
  const env = Deno.env.toObject();
  const name = Object.keys(env).find((n) => n.replace(/[\s_-]/g, '').toLowerCase() === want);
  return (name ? env[name] : '').trim().replace(/^['"]|['"]$/g, '');
}

type Params = Record<string, unknown>;

function encode(params: Params, prefix = '', out: string[] = []): string[] {
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) {
      v.forEach((item, i) => {
        if (typeof item === 'object' && item !== null) encode(item as Params, `${key}[${i}]`, out);
        else out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(item))}`);
      });
    } else if (typeof v === 'object') encode(v as Params, key, out);
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out;
}

export async function stripe<T = Record<string, unknown>>(method: 'GET' | 'POST' | 'DELETE', path: string, params?: Params): Promise<T> {
  const key = secret('STRIPE_SECRET_KEY');
  if (!key) throw new Error('stripe key missing');
  const body = params ? encode(params).join('&') : undefined;
  const url = `https://api.stripe.com/v1/${path}${method === 'GET' && body ? `?${body}` : ''}`;
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: method === 'POST' ? body : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`stripe ${res.status}: ${data?.error?.message ?? 'error'}`);
  return data as T;
}

export type WebStatus = { premium: boolean; premiumUntil: string | null; specials: Record<string, number>; comp?: boolean };

/** Premium + special-reading credits bought on the web. Refreshes a lapsed subscription from Stripe.
 *  Also counts a creator comp (free 3 months, creator_comps), which never touches Stripe. */
export async function webStatus(db: SupabaseClient, userId: string): Promise<WebStatus> {
  const [{ data: ent }, { data: buys }, { data: comps }] = await Promise.all([
    db.from('web_entitlements').select('*').eq('user_id', userId).maybeSingle(),
    db.from('web_purchases').select('special_id').eq('user_id', userId).eq('plan', 'special'),
    db.from('creator_comps').select('premium_until').eq('redeemed_by', userId).is('revoked_at', null)
      .gt('premium_until', new Date().toISOString()).order('premium_until', { ascending: false }).limit(1),
  ]);
  const specials: Record<string, number> = {};
  for (const b of buys ?? []) if (b.special_id) specials[b.special_id] = (specials[b.special_id] ?? 0) + 1;

  let until: string | null = ent?.premium_until ?? null;
  if (ent?.stripe_subscription && (!until || new Date(until) <= new Date())) {
    try {
      const sub = await stripe<{ status: string; current_period_end?: number; items?: { data: { current_period_end?: number }[] } }>(
        'GET', `subscriptions/${ent.stripe_subscription}`);
      const end = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
      if (['active', 'trialing'].includes(sub.status) && end) {
        until = new Date(end * 1000).toISOString();
        await db.from('web_entitlements').update({ premium_until: until, updated_at: new Date().toISOString() }).eq('user_id', userId);
      }
    } catch (e) {
      console.error('subscription refresh failed', e);
    }
  }
  const paid = !!until && new Date(until) > new Date();
  const compUntil: string | null = comps?.[0]?.premium_until ?? null;
  if (!paid && compUntil) return { premium: true, premiumUntil: compUntil, specials, comp: true };
  return { premium: paid, premiumUntil: until, specials };
}
