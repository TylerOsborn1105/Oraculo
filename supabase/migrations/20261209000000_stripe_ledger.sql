-- Every real (R$) in and out: first payments, renewals, refunds. Source of truth for creator payouts.
create table if not exists public.stripe_ledger (
  id text primary key,                 -- checkout session id | invoice id | refund_<charge id>
  user_id uuid references auth.users (id) on delete set null,  -- kept if the user deletes their account
  kind text not null check (kind in ('payment', 'renewal', 'refund')),
  plan text,
  amount int not null,                 -- minor units; refunds negative
  currency text not null,
  stripe_customer text,
  payment_intent text,
  at timestamptz not null default now()
);
create index if not exists stripe_ledger_user on public.stripe_ledger (user_id);
create index if not exists stripe_ledger_pi on public.stripe_ledger (payment_intent);
create index if not exists stripe_ledger_customer on public.stripe_ledger (stripe_customer);
alter table public.stripe_ledger enable row level security;  -- service role only

insert into public.stripe_ledger (id, user_id, kind, plan, amount, currency, at)
select session_id, user_id, 'payment', plan, coalesce(amount, 0), coalesce(currency, 'brl'), created_at
from public.web_purchases on conflict (id) do nothing;

-- Creator results, now on net money (payments + renewals − refunds).
drop view if exists public.creator_stats;
create view public.creator_stats with (security_invoker = true) as
with u as (
  select user_id, min(at) as first_seen,
         coalesce((array_agg(ref order by at) filter (where ref is not null))[1], '(organic)') as ref
  from public.events group by user_id
), m as (
  select user_id, sum(amount) filter (where kind <> 'refund') as gross, -sum(amount) filter (where kind = 'refund') as refunded,
         sum(amount) as net, bool_or(kind = 'payment' and plan = 'yearly' and amount = 0) as trial
  from public.stripe_ledger where user_id is not null group by user_id
)
select
  u.ref,
  count(*) as users,
  count(*) filter (where exists (select 1 from public.readings r where r.user_id = u.user_id and r.kind = 'ask')) as first_reading,
  count(*) filter (where exists (select 1 from public.events e where e.user_id = u.user_id and e.name = 'paywall_view')) as saw_paywall,
  count(*) filter (where exists (select 1 from public.events e where e.user_id = u.user_id and e.name = 'checkout_start')) as started_checkout,
  count(*) filter (where m.trial) as trials,
  count(*) filter (where m.net > 0) as buyers,
  coalesce(sum(m.gross), 0) / 100.0 as gross_brl,
  coalesce(sum(m.refunded), 0) / 100.0 as refunded_brl,
  coalesce(sum(m.net), 0) / 100.0 as revenue_brl,
  round(100.0 * count(*) filter (where m.net > 0) / nullif(count(*), 0), 2) as pay_pct
from u left join m using (user_id) group by u.ref order by users desc;

-- What each creator is owed per month: 30% of net money from people they brought, for 12 months
-- from each person's first visit. Month = calendar month in Brazil time.
create or replace view public.creator_payouts with (security_invoker = true) as
with u as (
  select user_id, min(at) as first_seen,
         (array_agg(ref order by at) filter (where ref is not null))[1] as ref
  from public.events group by user_id
)
select
  to_char(date_trunc('month', l.at at time zone 'America/Sao_Paulo'), 'YYYY-MM') as month,
  u.ref,
  l.currency,
  count(distinct l.user_id) filter (where l.kind <> 'refund') as paying_users,
  sum(l.amount) filter (where l.kind <> 'refund') / 100.0 as gross,
  coalesce(-sum(l.amount) filter (where l.kind = 'refund'), 0) / 100.0 as refunds,
  sum(l.amount) / 100.0 as net,
  round(greatest(sum(l.amount), 0) * 0.30 / 100.0, 2) as payout
from public.stripe_ledger l join u using (user_id)
where u.ref is not null and l.at < u.first_seen + interval '12 months'
group by 1, 2, 3 order by 1 desc, payout desc;

revoke all on public.creator_stats from anon, authenticated;
revoke all on public.creator_payouts from anon, authenticated;
revoke all on public.stripe_ledger from anon, authenticated;

-- Sweep Stripe every 30 minutes.
select cron.schedule('stripe-sync', '7,37 * * * *', $$
  select net.http_post(
    url := 'https://csmekqfbekigmgmmpsgw.supabase.co/functions/v1/stripe-sync',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select value from public.push_config where key = 'cron_key')),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
$$);

-- Nightly: delete anonymous accounts that never did anything (site-preview bots, bounced visits).
-- Only anonymous, older than 2 days, with no events, readings, purchases or money. Anyone who opened
-- the app has at least one event, so real users are never touched.
create or replace function public.cleanup_ghost_users() returns int
language plpgsql security definer set search_path = public, auth as $$
declare n int;
begin
  with gone as (
    delete from auth.users u
    where u.is_anonymous
      and u.created_at < now() - interval '2 days'
      and not exists (select 1 from public.events e where e.user_id = u.id)
      and not exists (select 1 from public.readings r where r.user_id = u.id)
      and not exists (select 1 from public.web_purchases w where w.user_id = u.id)
      and not exists (select 1 from public.stripe_ledger l where l.user_id = u.id)
    returning 1
  ) select count(*) into n from gone;
  return n;
end $$;
revoke all on function public.cleanup_ghost_users() from public, anon, authenticated;
select cron.schedule('ghost-cleanup', '23 7 * * *', $$ select public.cleanup_ghost_users(); $$);
