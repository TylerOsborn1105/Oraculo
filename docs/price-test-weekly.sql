-- Weekly Brazil price-test report: v1 vs v2_2027.
-- Paywall viewers, checkout starts, purchases, revenue, revenue per paywall viewer.
-- Exclude QA, bots, owners, and creators via report_exclusions.
-- Buyers and revenue come from stripe_ledger (net amount), not from the purchase event.
-- Cohort is profiles.price_cohort. Missing cohort counts as v1.

with bounds as (
  select
    date_trunc('week', now() at time zone 'America/Sao_Paulo') - interval '7 days' as start_at,
    date_trunc('week', now() at time zone 'America/Sao_Paulo') as end_at
),
eligible as (
  select e.*
  from public.events e
  where e.market = 'pt-BR'
    and not exists (
      select 1 from public.report_exclusions x where x.user_id = e.user_id
    )
),
weeks as (
  select
    date_trunc('week', e.at at time zone 'America/Sao_Paulo') as week_start,
    e.user_id,
    e.name
  from eligible e
  cross join bounds b
  where e.at >= b.start_at
    and e.at < b.end_at
    and e.name in ('paywall_view', 'checkout_start', 'purchase')
),
cohort as (
  select
    w.week_start,
    w.user_id,
    coalesce(p.price_cohort, 'v1') as price_cohort,
    bool_or(w.name = 'paywall_view') as saw_paywall,
    bool_or(w.name = 'checkout_start') as started_checkout
  from weeks w
  left join public.profiles p on p.user_id = w.user_id
  group by w.week_start, w.user_id, coalesce(p.price_cohort, 'v1')
),
revenue as (
  select
    date_trunc('week', l.at at time zone 'America/Sao_Paulo') as week_start,
    l.user_id,
    sum(l.amount) as net_centavos
  from public.stripe_ledger l
  cross join bounds b
  where l.user_id is not null
    and l.currency = 'brl'
    and l.at >= b.start_at
    and l.at < b.end_at
    and not exists (
      select 1 from public.report_exclusions x where x.user_id = l.user_id
    )
  group by 1, 2
)
select
  c.week_start::date as week_start,
  c.price_cohort,
  count(*) filter (where c.saw_paywall) as paywall_view_users,
  count(*) filter (where c.started_checkout) as checkout_starts,
  count(*) filter (where coalesce(r.net_centavos, 0) > 0) as purchases,
  coalesce(sum(r.net_centavos), 0) / 100.0 as revenue_brl,
  round(
    (coalesce(sum(r.net_centavos), 0) / 100.0)
    / nullif(count(*) filter (where c.saw_paywall), 0),
    2
  ) as revenue_per_paywall_viewer
from cohort c
left join revenue r
  on r.user_id = c.user_id
 and r.week_start = c.week_start
group by c.week_start, c.price_cohort
order by c.week_start, c.price_cohort;
