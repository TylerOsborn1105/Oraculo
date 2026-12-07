-- Web (Stripe) purchases. The app checks these alongside RevenueCat (Google Play).

create table if not exists public.web_entitlements (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  stripe_customer text,
  stripe_subscription text,
  premium_until timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.web_purchases (
  session_id text primary key,          -- Stripe Checkout Session id (makes confirmation idempotent)
  user_id uuid not null references auth.users (id) on delete cascade,
  plan text not null,                   -- monthly | yearly | pass_month | pass_year | special
  special_id text,
  amount int,
  currency text,
  created_at timestamptz not null default now()
);

create index if not exists web_purchases_user on public.web_purchases (user_id);

alter table public.web_entitlements enable row level security;
alter table public.web_purchases enable row level security;
create policy "own web entitlement" on public.web_entitlements for select using (auth.uid() = user_id);
create policy "own web purchases" on public.web_purchases for select using (auth.uid() = user_id);
