-- Users kept out of the reporting views: our own QA runs, the owner's test purchases,
-- and crawlers/bots that opened the site. Tagged one user_id at a time, never by time window.
-- Nothing is deleted; remove a row to bring a user back into the numbers.
create table if not exists public.report_exclusions (
  user_id  uuid primary key,
  reason   text not null check (reason in ('qa', 'owner', 'bot')),
  note     text,
  added_at timestamptz not null default now()
);
alter table public.report_exclusions enable row level security;
revoke all on public.report_exclusions from anon, authenticated;

create or replace view public.creator_stats with (security_invoker = true) as
with u as (
  select user_id, min(at) as first_seen,
         coalesce((array_agg(ref order by at) filter (where ref is not null))[1], '(organic)') as ref
  from public.events
  where not exists (select 1 from public.report_exclusions x where x.user_id = events.user_id)
  group by user_id
), m as (
  select user_id,
         sum(amount) filter (where kind <> 'refund') as gross,
         -sum(amount) filter (where kind = 'refund') as refunded,
         sum(amount) as net,
         bool_or(kind = 'payment' and plan = 'yearly' and amount = 0) as trial
  from public.stripe_ledger
  where user_id is not null
  group by user_id
)
select u.ref,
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
from u left join m using (user_id)
group by u.ref
order by count(*) desc;

create or replace view public.creator_payouts with (security_invoker = true) as
with u as (
  select user_id, min(at) as first_seen,
         (array_agg(ref order by at) filter (where ref is not null))[1] as ref
  from public.events
  where not exists (select 1 from public.report_exclusions x where x.user_id = events.user_id)
  group by user_id
)
select to_char(date_trunc('month', l.at at time zone 'America/Sao_Paulo'), 'YYYY-MM') as month,
  u.ref,
  l.currency,
  count(distinct l.user_id) filter (where l.kind <> 'refund') as paying_users,
  sum(l.amount) filter (where l.kind <> 'refund') / 100.0 as gross,
  coalesce(-sum(l.amount) filter (where l.kind = 'refund'), 0) / 100.0 as refunds,
  sum(l.amount) / 100.0 as net,
  round(greatest(sum(l.amount), 0) * 0.30 / 100.0, 2) as payout
from public.stripe_ledger l join u using (user_id)
where u.ref is not null and l.at < u.first_seen + interval '1 year'
group by 1, u.ref, l.currency
order by 1 desc, payout desc;

create or replace view public.funnel with (security_invoker = true) as
select name, props->>'step' as step, count(distinct user_id) as users
from public.events
where not exists (select 1 from public.report_exclusions x where x.user_id = events.user_id)
group by name, props->>'step'
order by users desc;

revoke all on public.creator_stats from anon, authenticated;
revoke all on public.creator_payouts from anon, authenticated;
revoke all on public.funnel from anon, authenticated;
