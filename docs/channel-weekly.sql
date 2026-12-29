-- Weekly per-channel report for Dona Cida (pt-BR) and Doña Lupe (es-MX).
-- First-touch marketing source lives on events.props (acq_source), never on events.ref.
-- Creator codes stay on events.ref and are unchanged by this query.
-- Exclude QA, bots, owners, and creators via report_exclusions.
--
-- first_visits     = people whose first event falls in the window
-- profiles_created = of those, people who finished a profile row
-- with_reading     = of those, people with at least one reading
-- buyers           = of those, people with a net-positive Stripe ledger

with bounds as (
  select
    date_trunc('week', now() at time zone 'America/Sao_Paulo') - interval '7 days' as start_at,
    date_trunc('week', now() at time zone 'America/Sao_Paulo') as end_at
),
eligible as (
  select e.*
  from public.events e
  where not exists (
    select 1 from public.report_exclusions x where x.user_id = e.user_id
  )
),
first_touch as (
  select
    e.user_id,
    min(e.at) as first_seen,
    coalesce(
      (array_agg(e.props->>'acq_source' order by e.at) filter (where e.props->>'acq_source' is not null))[1],
      '(organic)'
    ) as channel,
    coalesce(
      (array_agg(e.market order by e.at) filter (where e.market is not null))[1],
      'pt-BR'
    ) as event_market
  from eligible e
  group by e.user_id
),
cohort as (
  select
    f.user_id,
    coalesce(p.market, f.event_market, 'pt-BR') as market,
    f.channel
  from first_touch f
  left join public.profiles p on p.user_id = f.user_id
  cross join bounds b
  where f.first_seen >= b.start_at
    and f.first_seen < b.end_at
    and coalesce(p.market, f.event_market, 'pt-BR') in ('pt-BR', 'es-MX')
),
buyers as (
  select user_id
  from public.stripe_ledger
  where user_id is not null
  group by user_id
  having sum(amount) > 0
)
select
  c.market,
  c.channel,
  count(*) as first_visits,
  count(*) filter (where p.user_id is not null) as profiles_created,
  count(*) filter (
    where exists (select 1 from public.readings r where r.user_id = c.user_id)
  ) as with_reading,
  count(*) filter (where b.user_id is not null) as buyers
from cohort c
left join public.profiles p on p.user_id = c.user_id
left join buyers b on b.user_id = c.user_id
group by c.market, c.channel
order by c.market, first_visits desc, c.channel;
