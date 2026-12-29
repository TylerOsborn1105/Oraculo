-- Brazil new-user price test. Existing profiles stay on v1 (today's prices).
-- The production switch lives in push_config and ships OFF. Do not turn it on
-- until the owner gives the go-ahead.
-- Safe to apply before the matching function deploy: old code ignores the column.

alter table public.profiles
  add column if not exists price_cohort text not null default 'v1';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_price_cohort_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_price_cohort_check
      check (price_cohort in ('v1', 'v2_2027'));
  end if;
end $$;

create index if not exists profiles_price_cohort
  on public.profiles (price_cohort);

insert into public.push_config (key, value)
values
  ('price_test_br_v2', 'off'),
  ('price_test_br_v2_qa', 'off')
on conflict (key) do nothing;

-- Stamp the cohort on INSERT so every creation path (reading, credit grants)
-- gets the same value. The production switch is the only thing this trigger reads.
-- Preview QA upgrades happen later in the billing/reading functions, never here,
-- so a real user on donacida.app cannot land in v2 while the switch is off.
create or replace function public.profiles_assign_price_cohort()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  switch_on boolean;
begin
  if new.market is distinct from 'pt-BR' then
    new.price_cohort := 'v1';
    return new;
  end if;
  select lower(coalesce(value, 'off')) in ('on', '1', 'true')
    into switch_on
    from public.push_config
    where key = 'price_test_br_v2';
  if switch_on then
    new.price_cohort := 'v2_2027';
  else
    new.price_cohort := coalesce(nullif(new.price_cohort, ''), 'v1');
    if new.price_cohort not in ('v1', 'v2_2027') then
      new.price_cohort := 'v1';
    end if;
    -- Switch off: ignore any client-supplied cohort. New rows stay on v1
    -- unless a later server-side QA upgrade (preview only) changes them.
    new.price_cohort := 'v1';
  end if;
  return new;
end $$;

revoke all on function public.profiles_assign_price_cohort() from public, anon, authenticated;

drop trigger if exists profiles_assign_price_cohort on public.profiles;
create trigger profiles_assign_price_cohort
  before insert on public.profiles
  for each row
  execute function public.profiles_assign_price_cohort();

-- Cohort is server-owned. Authenticated users can still read their own row.
revoke update (price_cohort) on public.profiles from anon, authenticated;
