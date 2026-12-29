-- Weekly before/after report for the pt-BR goal-and-commitment flow.
-- Launch is to everyone in Brazil (no A/B split). Compare weeks before vs after.
-- Exclude QA, bots, owners, and creators via report_exclusions.
-- Buyers are confirmed from stripe_ledger (net amount > 0), not from the purchase event.
-- Next-day return: a person with a first reading who has any later event on the next
-- calendar day in America/Sao_Paulo.
--
-- first_reading     = people whose first ask reading falls in the week
-- flow_view         = of those, people who saw the goal flow
-- flow_answer       = of those, people who answered at least one goal question
-- commitment_yes    = of those, people who accepted the 30-day commitment
-- commitment_skip   = of those, people who skipped the commitment screen
-- flow_skip         = of those, people who skipped any goal-flow step
-- paywall_view      = of those, people who saw the paywall
-- checkout_start    = of those, people who started checkout
-- buyers            = of those, people with a net-positive Stripe ledger
-- next_day_return   = of those, people who came back the next Sao Paulo day

with bounds as (
  select
    date_trunc('week', now() at time zone 'America/Sao_Paulo') - interval '7 days' as start_at,
    date_trunc('week', now() at time zone 'America/Sao_Paulo') as end_at
),
eligible as (
  select e.*
  from public.events e
  where coalesce(e.market, 'pt-BR') = 'pt-BR'
    and not exists (
      select 1 from public.report_exclusions x where x.user_id = e.user_id
    )
),
first_reading as (
  select r.user_id, min(r.created_at) as first_at
  from public.readings r
  where r.kind = 'ask'
    and not exists (
      select 1 from public.report_exclusions x where x.user_id = r.user_id
    )
  group by r.user_id
),
cohort as (
  select
    f.user_id,
    f.first_at,
    (f.first_at at time zone 'America/Sao_Paulo')::date as first_day
  from first_reading f
  left join public.profiles p on p.user_id = f.user_id
  cross join bounds b
  where f.first_at >= b.start_at
    and f.first_at < b.end_at
    and coalesce(p.market, 'pt-BR') = 'pt-BR'
),
buyers as (
  select user_id
  from public.stripe_ledger
  where user_id is not null
  group by user_id
  having sum(amount) > 0
)
select
  date_trunc('week', c.first_at at time zone 'America/Sao_Paulo')::date as week_start,
  count(*) as first_reading,
  count(*) filter (
    where exists (select 1 from eligible e where e.user_id = c.user_id and e.name = 'goal_flow_view')
  ) as flow_view,
  count(*) filter (
    where exists (select 1 from eligible e where e.user_id = c.user_id and e.name = 'goal_answer')
  ) as flow_answer,
  count(*) filter (
    where exists (
      select 1 from eligible e
      where e.user_id = c.user_id and e.name = 'goal_commitment' and e.props->>'result' = 'accepted'
    )
  ) as commitment_yes,
  count(*) filter (
    where exists (
      select 1 from eligible e
      where e.user_id = c.user_id and e.name = 'goal_commitment' and e.props->>'result' = 'skipped'
    )
  ) as commitment_skip,
  count(*) filter (
    where exists (select 1 from eligible e where e.user_id = c.user_id and e.name = 'goal_flow_skip')
  ) as flow_skip,
  count(*) filter (
    where exists (select 1 from eligible e where e.user_id = c.user_id and e.name = 'paywall_view')
  ) as paywall_view,
  count(*) filter (
    where exists (select 1 from eligible e where e.user_id = c.user_id and e.name = 'checkout_start')
  ) as checkout_start,
  count(*) filter (where b.user_id is not null) as buyers,
  count(*) filter (
    where exists (
      select 1 from eligible e
      where e.user_id = c.user_id
        and (e.at at time zone 'America/Sao_Paulo')::date = c.first_day + 1
    )
  ) as next_day_return
from cohort c
left join buyers b on b.user_id = c.user_id
group by 1
order by 1;
