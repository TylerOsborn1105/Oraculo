// POST /functions/v1/renewal-reminder — yearly auto-renew reminder for California ARL.
// Called by pg_cron with header x-cron-key. Does not send mail unless RESEND_API_KEY is set
// and RENEWAL_REMINDER_DRY_RUN is not "1". This function is not deployed by the PR that adds it.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { stripe } from '../_shared/web.ts';
import { reminderEmail, yearlyReminderDue } from '../_shared/renewalReminder.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });

async function cfg(key: string) {
  const { data } = await db.from('push_config').select('value').eq('key', key).maybeSingle();
  return data?.value as string | undefined;
}

function moneyLabel(amount: number, currency: string): string {
  const code = (currency || '').toLowerCase();
  const major = amount / 100;
  const body = Number.isInteger(major) ? String(major) : major.toFixed(2);
  if (code === 'usd') return `$${body} USD`;
  if (code === 'mxn') return `$${body} MXN`;
  if (code === 'brl') return `R$ ${body}`;
  return `${body} ${code.toUpperCase()}`;
}

async function sendMail(to: string, subject: string, text: string): Promise<boolean> {
  const key = (Deno.env.get('RESEND_API_KEY') ?? '').trim();
  const from = (Deno.env.get('RENEWAL_FROM_EMAIL') ?? 'Doña Lupe <beth.t@example.com>').trim();
  if (!key) return false;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, text }),
  });
  return res.ok;
}

Deno.serve(async (req) => {
  const key = req.headers.get('x-cron-key') ?? '';
  if (!key || key !== (await cfg('cron_key'))) return json({ error: 'auth' }, 401);

  const dry = (Deno.env.get('RENEWAL_REMINDER_DRY_RUN') ?? '1') !== '0' || !(Deno.env.get('RESEND_API_KEY') ?? '').trim();
  const { data: rows, error } = await db.from('web_entitlements')
    .select('user_id, email, stripe_subscription, premium_until')
    .not('stripe_subscription', 'is', null)
    .not('email', 'is', null)
    .limit(200);
  if (error) return json({ error: 'generic' }, 500);

  let due = 0;
  let sent = 0;
  let skipped = 0;
  for (const row of rows ?? []) {
    if (!row.stripe_subscription || !row.email) {
      skipped++;
      continue;
    }
    let sub: {
      status: string;
      cancel_at_period_end?: boolean;
      current_period_end?: number;
      items?: { data: { current_period_end?: number; price?: { recurring?: { interval?: string }; unit_amount?: number; currency?: string } }[] };
    };
    try {
      sub = await stripe('GET', `subscriptions/${row.stripe_subscription}`);
    } catch {
      skipped++;
      continue;
    }
    const item = sub.items?.data?.[0];
    const end = sub.current_period_end ?? item?.current_period_end ?? null;
    if (!yearlyReminderDue({
      interval: item?.price?.recurring?.interval,
      status: sub.status,
      currentPeriodEnd: end,
      cancelAtPeriodEnd: !!sub.cancel_at_period_end,
    })) {
      skipped++;
      continue;
    }
    due++;
    const periodEnd = new Date((end as number) * 1000).toISOString();
    const { data: already } = await db.from('renewal_reminders').select('user_id').eq('user_id', row.user_id).eq('period_end', periodEnd).maybeSingle();
    if (already) {
      skipped++;
      continue;
    }
    const amount = item?.price?.unit_amount ?? 0;
    const currency = item?.price?.currency ?? 'mxn';
    const mail = reminderEmail({
      amountLabel: moneyLabel(amount, currency),
      intervalLabel: 'una vez al año',
      renewsOn: new Date((end as number) * 1000).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' }),
    });
    if (dry) {
      console.log('renewal-reminder dry-run', row.user_id, periodEnd, mail.subject);
      continue;
    }
    const ok = await sendMail(row.email, mail.subject, mail.text);
    if (!ok) {
      skipped++;
      continue;
    }
    await db.from('renewal_reminders').insert({ user_id: row.user_id, period_end: periodEnd, sent_at: new Date().toISOString() });
    sent++;
  }
  return json({ ok: true, dry, due, sent, skipped });
});
