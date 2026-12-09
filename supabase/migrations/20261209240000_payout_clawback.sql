-- Payout safety net: disputes (chargebacks) and carry-forward of negative balances.
--  * stripe_ledger.kind also allows 'dispute' (funds withdrawn, negative) and 'dispute_reversal' (dispute won, positive).
--    Ledger rows are append-only: a won dispute adds a reversal row, it never edits the withdrawal.
--  * creator_payouts: a creator's payable amount is never negative. A month that nets below zero (later-month refund or
--    chargeback, or Stripe fees) becomes a deficit that is carried into the following months until it is used up.
--    Columns 1-10 are unchanged; disputes, carried_in and carried_out are added at the end.
--  * creator_stats: gross counts only real payments; refunds and chargebacks are shown as refunded_brl.

alter table public.stripe_ledger drop constraint if exists stripe_ledger_kind_check;
alter table public.stripe_ledger add constraint stripe_ledger_kind_check
  check (kind = any (array['payment'::text, 'renewal'::text, 'refund'::text, 'dispute'::text, 'dispute_reversal'::text]));

create or replace view public.creator_payouts with (security_invoker = true) as
with recursive u as (
  select user_id, min(at) as first_seen,
         (array_agg(ref order by at) filter (where ref is not null))[1] as ref
  from public.events
  where not exists (select 1 from public.report_exclusions x where x.user_id = events.user_id)
  group by user_id
), m as (
  select to_char(date_trunc('month', l.at at time zone 'America/Sao_Paulo'), 'YYYY-MM') as month,
    u.ref,
    l.currency,
    count(distinct l.user_id) filter (where l.kind in ('payment', 'renewal')) as paying_users,
    coalesce(sum(l.amount) filter (where l.kind in ('payment', 'renewal')), 0)::numeric as gross_c,
    coalesce(-sum(l.amount) filter (where l.kind = 'refund'), 0)::numeric as refunds_c,
    coalesce(-sum(l.amount) filter (where l.kind in ('dispute', 'dispute_reversal')), 0)::numeric as disputes_c,
    (sum(l.amount) - coalesce(sum(l.fee), 0))::numeric as net_c,
    coalesce(sum(l.fee), 0)::numeric as fees_c,
    count(*) filter (where l.kind in ('payment', 'renewal') and l.amount > 0 and l.fee is null) as fees_pending
  from public.stripe_ledger l join u using (user_id)
  where u.ref is not null and u.ref <> 'invite' and l.at < u.first_seen + interval '1 year'
  group by 1, u.ref, l.currency
), seq as (
  select m.*, row_number() over (partition by ref, currency order by month) as rn from m
), walk as (
  select seq.*, 0::numeric as carried_in, least(0::numeric, seq.net_c) as carried_out
  from seq where rn = 1
  union all
  select s.*, w.carried_out, least(0::numeric, s.net_c + w.carried_out)
  from seq s join walk w on s.ref = w.ref and s.currency = w.currency and s.rn = w.rn + 1
)
select month, ref, currency, paying_users,
  gross_c / 100.0 as gross,
  refunds_c / 100.0 as refunds,
  net_c / 100.0 as net,
  round(greatest(net_c + carried_in, 0) * 0.30 / 100.0, 2) as payout,
  fees_c / 100.0 as fees,
  fees_pending,
  disputes_c / 100.0 as disputes,
  carried_in / 100.0 as carried_in,
  carried_out / 100.0 as carried_out
from walk
order by month desc, payout desc;
revoke all on public.creator_payouts from anon, authenticated;

create or replace view public.creator_stats with (security_invoker = true) as
with u as (
  select user_id, min(at) as first_seen,
         coalesce((array_agg(ref order by at) filter (where ref is not null))[1], '(organic)') as ref
  from public.events
  where not exists (select 1 from public.report_exclusions x where x.user_id = events.user_id)
  group by user_id
), m as (
  select user_id,
    sum(amount) filter (where kind in ('payment', 'renewal')) as gross,
    -sum(amount) filter (where kind in ('refund', 'dispute', 'dispute_reversal')) as refunded,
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
