-- Personal invite links: every user gets a short code; a friend who arrives through it is linked once.
alter table public.profiles
  add column if not exists invite_code text unique,
  add column if not exists invited_by uuid references auth.users(id) on delete set null,
  add column if not exists invite_rewarded_at timestamptz;
create index if not exists profiles_invited_by on public.profiles (invited_by, invite_rewarded_at);
