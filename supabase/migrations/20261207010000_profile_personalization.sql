-- Onboarding answers used to personalise readings.
alter table public.profiles
  add column if not exists first_name text,
  add column if not exists birth_date date,
  add column if not exists focus text check (focus in ('love', 'work', 'family', 'self')),
  add column if not exists relationship text check (relationship in ('single', 'dating', 'committed', 'complicated'));
