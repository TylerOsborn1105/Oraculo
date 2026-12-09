// Move a web purchase to another browser or phone. Instagram's in-app browser, Safari and the home-screen app each
// get their own anonymous account, so each account has a private transfer code: the "open in browser" link carries
// it, and Settings shows it to copy. Redeeming moves Premium and unused question/special credits to the account
// she's using now. Creator credit stays with the original account's ledger rows.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAX_TRIES_PER_HOUR = 10;

const newCode = () => {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  const s = [...b].map((x) => ALPHABET[x % ALPHABET.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4)}`;
};
export const cleanCode = (c: unknown) => {
  const s = (typeof c === 'string' ? c : '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return s.length === 8 ? `${s.slice(0, 4)}-${s.slice(4)}` : null;
};

/** This account's code (made on first ask). */
export async function transferCode(db: SupabaseClient, userId: string): Promise<string> {
  const { data } = await db.from('transfer_codes').select('code').eq('user_id', userId).maybeSingle();
  if (data?.code) return data.code;
  for (let i = 0; i < 5; i++) {
    const code = newCode();
    const { error } = await db.from('transfer_codes').insert({ user_id: userId, code });
    if (!error) return code;
    const { data: again } = await db.from('transfer_codes').select('code').eq('user_id', userId).maybeSingle();
    if (again?.code) return again.code; // another tab made it first
  }
  throw new Error('transfer code');
}

/** Moves everything paid for from the code's account to `userId`. */
export async function redeemTransfer(db: SupabaseClient, userId: string, code: string): Promise<'ok' | 'bad_code' | 'own_code' | 'rate'> {
  const hourAgo = new Date(Date.now() - 3600000).toISOString();
  const { count } = await db.from('events').select('id', { count: 'exact', head: true })
    .eq('user_id', userId).eq('name', 'transfer_try').gte('at', hourAgo);
  if ((count ?? 0) >= MAX_TRIES_PER_HOUR) return 'rate';
  await db.from('events').insert({ user_id: userId, name: 'transfer_try', props: {} });

  const { data: row } = await db.from('transfer_codes').select('user_id').eq('code', code).maybeSingle();
  if (!row) return 'bad_code';
  const from = row.user_id as string;
  if (from === userId) return 'own_code';
  const now = new Date().toISOString();

  // Premium (pass or subscription).
  const [{ data: old }, { data: mine }] = await Promise.all([
    db.from('web_entitlements').select('*').eq('user_id', from).maybeSingle(),
    db.from('web_entitlements').select('*').eq('user_id', userId).maybeSingle(),
  ]);
  if (old && !mine) {
    await db.from('web_entitlements').update({ user_id: userId, updated_at: now }).eq('user_id', from);
  } else if (old && mine) {
    const later = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);
    await db.from('web_entitlements').update({
      premium_until: later(mine.premium_until, old.premium_until),
      stripe_subscription: mine.stripe_subscription ?? old.stripe_subscription,
      stripe_customer: mine.stripe_customer ?? old.stripe_customer,
      email: mine.email ?? old.email, updated_at: now,
    }).eq('user_id', userId);
    await db.from('web_entitlements').update({ premium_until: null, stripe_subscription: null, updated_at: now }).eq('user_id', from);
  }

  // Unused bonus questions and gifted/bought special credits.
  const [{ data: pf }, { data: pt }] = await Promise.all([
    db.from('profiles').select('bonus_questions, gift_specials').eq('user_id', from).maybeSingle(),
    db.from('profiles').select('bonus_questions, gift_specials').eq('user_id', userId).maybeSingle(),
  ]);
  if (pf && pt && ((pf.bonus_questions ?? 0) > 0 || (pf.gift_specials ?? 0) > 0)) {
    await db.from('profiles').update({
      bonus_questions: (pt.bonus_questions ?? 0) + (pf.bonus_questions ?? 0),
      gift_specials: (pt.gift_specials ?? 0) + (pf.gift_specials ?? 0),
    }).eq('user_id', userId);
    await db.from('profiles').update({ bonus_questions: 0, gift_specials: 0 }).eq('user_id', from);
  }
  // Bought special readings not yet read (count by special id) become gift credits on the new account.
  const [{ data: buys }, { data: used }] = await Promise.all([
    db.from('web_purchases').select('special_id').eq('user_id', from).eq('plan', 'special'),
    db.from('readings').select('special_id').eq('user_id', from).eq('kind', 'special').eq('paid', true),
  ]);
  const left: Record<string, number> = {};
  for (const b of buys ?? []) if (b.special_id) left[b.special_id] = (left[b.special_id] ?? 0) + 1;
  for (const r of used ?? []) if (r.special_id) left[r.special_id] = (left[r.special_id] ?? 0) - 1;
  const unread = Object.values(left).reduce((a, n) => a + Math.max(0, n), 0);
  if (unread > 0 && pt) {
    const { data: cur } = await db.from('profiles').select('gift_specials').eq('user_id', userId).maybeSingle();
    await db.from('profiles').update({ gift_specials: (cur?.gift_specials ?? 0) + unread }).eq('user_id', userId);
    // Mark them read on the old account so they can't be moved twice.
    await db.from('web_purchases').update({ plan: 'special_moved' }).eq('user_id', from).eq('plan', 'special');
  }

  // One use: the old account gets a fresh code.
  await db.from('transfer_codes').update({ code: newCode(), created_at: now }).eq('user_id', from);
  await db.from('events').insert({ user_id: userId, name: 'transfer', props: { from } });
  return 'ok';
}
