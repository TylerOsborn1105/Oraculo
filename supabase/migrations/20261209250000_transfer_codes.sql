-- Private per-account code that moves web purchases to another browser (billing: transfer_code / transfer_redeem).
-- Replaces the email restore (restore_codes is unused, kept empty). Service role only.
create table if not exists public.transfer_codes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now()
);
alter table public.transfer_codes enable row level security;
revoke all on public.transfer_codes from anon, authenticated;
