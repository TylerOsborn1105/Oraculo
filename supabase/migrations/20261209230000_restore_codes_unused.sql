-- One-time codes for "recover my purchase by email" (billing: restore_start / restore_confirm). Service role only.
create table if not exists public.restore_codes (
  id bigserial primary key,
  email text not null,
  requested_by uuid not null references auth.users (id) on delete cascade,
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists restore_codes_email on public.restore_codes (email, created_at);
create index if not exists restore_codes_user on public.restore_codes (requested_by, created_at);
alter table public.restore_codes enable row level security;
revoke all on public.restore_codes from anon, authenticated;
create index if not exists web_entitlements_email on public.web_entitlements (lower(email));
