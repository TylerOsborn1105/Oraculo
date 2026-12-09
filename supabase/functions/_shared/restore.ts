// Restore a web purchase on another browser or phone. Instagram's in-app browser, Safari and the home-screen app
// each get their own anonymous account, so a buyer proves the email she paid with (a 6-digit code) and her
// Premium moves to the account she's using now. Creator credit stays with the original account's ledger rows.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { secret } from './web.ts';

const CODE_MINUTES = 15;
const MAX_ATTEMPTS = 5;
const MAX_CODES_PER_HOUR = 5;

const sha = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');

// Case-insensitive exact match: escape LIKE wildcards so "%@x.com" can't match other people's emails.
const exact = (email: string) => email.replace(/[\\%_]/g, (c) => `\\${c}`);

export const cleanEmail = (e: unknown) => {
  const s = typeof e === 'string' ? e.trim().toLowerCase() : '';
  return /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/.test(s) ? s : null;
};

const MAIL: Record<string, { from: string; subject: string; body: (code: string) => string }> = {
  'pt-BR': {
    from: 'Dona Cida <ola@donacida.app>',
    subject: 'Seu código para recuperar o Premium',
    body: (c) => `<p>Oi, minha flor.</p><p>Seu código é <b style="font-size:22px;letter-spacing:3px">${c}</b>. Ele vale por ${CODE_MINUTES} minutos.</p><p>Se não foi você que pediu, pode ignorar este e-mail.</p><p>Dona Cida</p>`,
  },
  'es-MX': {
    from: 'Doña Lupe <hola@donalupe.app>',
    subject: 'Tu código para recuperar Premium',
    body: (c) => `<p>Hola, corazón.</p><p>Tu código es <b style="font-size:22px;letter-spacing:3px">${c}</b>. Vale por ${CODE_MINUTES} minutos.</p><p>Si no lo pediste tú, ignora este correo.</p><p>Doña Lupe</p>`,
  },
};

/** Sends a code if a purchase exists for this email. Always answers the same way, so emails can't be probed. */
export async function startRestore(db: SupabaseClient, userId: string, email: string, market: string): Promise<'sent' | 'rate' | 'unavailable'> {
  const key = secret('RESEND_API_KEY');
  if (!key) return 'unavailable';
  const hourAgo = new Date(Date.now() - 3600000).toISOString();
  const [{ count: byUser }, { count: byEmail }] = await Promise.all([
    db.from('restore_codes').select('id', { count: 'exact', head: true }).eq('requested_by', userId).gte('created_at', hourAgo),
    db.from('restore_codes').select('id', { count: 'exact', head: true }).eq('email', email).gte('created_at', hourAgo),
  ]);
  if ((byUser ?? 0) >= MAX_CODES_PER_HOUR || (byEmail ?? 0) >= MAX_CODES_PER_HOUR) return 'rate';

  const { count: found } = await db.from('web_entitlements').select('user_id', { count: 'exact', head: true })
    .ilike('email', exact(email)).neq('user_id', userId);
  if (!found) return 'sent';

  const n = new Uint32Array(1);
  crypto.getRandomValues(n);
  const code = String(n[0] % 1000000).padStart(6, '0');
  await db.from('restore_codes').insert({
    email, requested_by: userId, code_hash: await sha(`${email}:${code}`),
    expires_at: new Date(Date.now() + CODE_MINUTES * 60000).toISOString(),
  });
  const m = MAIL[market] ?? MAIL['pt-BR'];
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: m.from, to: [email], subject: m.subject, html: m.body(code) }),
  });
  if (!res.ok) {
    console.error('restore email failed', res.status, await res.text());
    return 'unavailable';
  }
  return 'sent';
}

/** Checks the code and moves Premium from the account(s) that paid with this email to `userId`. */
export async function confirmRestore(db: SupabaseClient, userId: string, email: string, code: string): Promise<'ok' | 'bad_code' | 'expired'> {
  const { data: row } = await db.from('restore_codes').select('*').eq('email', email).eq('requested_by', userId)
    .is('used_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (!row || new Date(row.expires_at) < new Date() || row.attempts >= MAX_ATTEMPTS) return 'expired';
  if (row.code_hash !== (await sha(`${email}:${code.replace(/\D/g, '')}`))) {
    await db.from('restore_codes').update({ attempts: row.attempts + 1 }).eq('id', row.id);
    return 'bad_code';
  }
  await db.from('restore_codes').update({ used_at: new Date().toISOString() }).eq('id', row.id);

  const { data: old } = await db.from('web_entitlements').select('*').ilike('email', exact(email)).neq('user_id', userId)
    .order('premium_until', { ascending: false, nullsFirst: false });
  const best = old?.[0];
  if (!best) return 'ok';
  const { data: mine } = await db.from('web_entitlements').select('*').eq('user_id', userId).maybeSingle();
  const now = new Date().toISOString();
  if (!mine) {
    await db.from('web_entitlements').update({ user_id: userId, updated_at: now }).eq('user_id', best.user_id);
  } else {
    const later = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);
    await db.from('web_entitlements').update({
      premium_until: later(mine.premium_until, best.premium_until),
      stripe_subscription: mine.stripe_subscription ?? best.stripe_subscription,
      stripe_customer: mine.stripe_customer ?? best.stripe_customer,
      email: mine.email ?? best.email, updated_at: now,
    }).eq('user_id', userId);
    await db.from('web_entitlements').update({ premium_until: null, stripe_subscription: null, updated_at: now }).eq('user_id', best.user_id);
  }
  // Older duplicates (paid twice with the same email): their time is not added, only the best one moves.
  await db.from('events').insert({ user_id: userId, name: 'restore', props: { from: best.user_id }, market: null });
  return 'ok';
}
