-- One shared daily streak per person. Both profiles point at each other.
-- The day counts only when both have a daily card for that date (see the reading function).
alter table public.profiles
  add column if not exists streak_partner uuid references auth.users (id) on delete set null,
  add column if not exists shared_streak int not null default 0,
  add column if not exists shared_last date;

-- Nobody can be two people's partner. The pair is (A -> B) and (B -> A), so the values differ.
create unique index if not exists profiles_streak_partner_unique
  on public.profiles (streak_partner)
  where streak_partner is not null;
