-- Oráculo: profiles + readings. All writes go through the `reading` edge function (service role).

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  market text not null default 'pt-BR',
  free_questions_used int not null default 0,
  daily_date date,
  daily_reading_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.readings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  market text not null,
  kind text not null check (kind in ('daily', 'ask', 'special')),
  special_id text,
  paid boolean not null default false,
  deck text not null check (deck in ('tarot', 'cigano')),
  question text,
  cards jsonb not null,
  text text not null,
  created_at timestamptz not null default now()
);

create index if not exists readings_user_created on public.readings (user_id, created_at desc);
create index if not exists readings_user_special on public.readings (user_id, special_id) where kind = 'special';

alter table public.profiles enable row level security;
alter table public.readings enable row level security;

-- Users can read their own data (history screen); nobody writes from the client.
create policy "own profile" on public.profiles for select using (auth.uid() = user_id);
create policy "own readings" on public.readings for select using (auth.uid() = user_id);
