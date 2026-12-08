-- Funnel tracking + creator attribution. First-party only: no third-party scripts, no cookies.
create table if not exists public.events (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now(),
  name text not null check (char_length(name) <= 40),
  props jsonb not null default '{}'::jsonb,
  ref text check (char_length(ref) <= 40),
  market text
);
create index if not exists events_name_at on public.events (name, at);
create index if not exists events_user on public.events (user_id);
alter table public.events enable row level security;
drop policy if exists "insert own events" on public.events;
create policy "insert own events" on public.events for insert to authenticated with check (auth.uid() = user_id);

-- First-touch creator code (?c=maria). Set once, never overwritten.
alter table public.profiles add column if not exists ref text;

-- Per-creator results, first-touch by the earliest event carrying a ref. Service role only.
create view public.creator_stats with (security_invoker = true) as
with u as (
  select user_id, min(at) as first_seen,
         coalesce((array_agg(ref order by at) filter (where ref is not null))[1], '(organic)') as ref
  from public.events group by user_id
)
select
  u.ref,
  count(*) as users,
  count(*) filter (where exists (select 1 from public.readings r where r.user_id = u.user_id and r.kind = 'ask')) as first_reading,
  count(*) filter (where exists (select 1 from public.events e where e.user_id = u.user_id and e.name = 'paywall_view')) as saw_paywall,
  count(*) filter (where exists (select 1 from public.events e where e.user_id = u.user_id and e.name = 'checkout_start')) as started_checkout,
  count(*) filter (where exists (select 1 from public.web_purchases w where w.user_id = u.user_id)) as buyers,
  coalesce(sum((select sum(w.amount) from public.web_purchases w where w.user_id = u.user_id)), 0) / 100.0 as revenue_brl,
  round(100.0 * count(*) filter (where exists (select 1 from public.web_purchases w where w.user_id = u.user_id)) / nullif(count(*), 0), 2) as pay_pct
from u group by u.ref order by users desc;

create or replace view public.funnel with (security_invoker = true) as
select name, props->>'step' as step, count(distinct user_id) as users
from public.events group by 1, 2 order by users desc;

revoke all on public.creator_stats from anon, authenticated;
revoke all on public.funnel from anon, authenticated;
