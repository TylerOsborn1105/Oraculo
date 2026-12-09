-- Creators get 30% of true net: what people paid, minus refunds, minus Stripe's fees.
-- stripe-sync fills `fee` (charge currency, minor units) from each charge's balance transaction.
alter table public.stripe_ledger add column if not exists fee int;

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
  (sum(l.amount) - coalesce(sum(l.fee), 0)) / 100.0 as net,
  round(greatest(sum(l.amount) - coalesce(sum(l.fee), 0), 0) * 0.30 / 100.0, 2) as payout,
  coalesce(sum(l.fee), 0) / 100.0 as fees,
  count(*) filter (where l.kind <> 'refund' and l.amount > 0 and l.fee is null) as fees_pending
from public.stripe_ledger l join u using (user_id)
where u.ref is not null and u.ref <> 'invite' and l.at < u.first_seen + interval '1 year'
group by 1, u.ref, l.currency
order by 1 desc, payout desc;
revoke all on public.creator_payouts from anon, authenticated;
