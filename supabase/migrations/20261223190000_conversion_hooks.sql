-- Second free question (Day 2 or home-screen install), one free 2027 card,
-- and last-seen for Day-2 / dormant comeback. Shared by pt-BR and es-MX.
-- Idempotent. Safe to apply before the matching reading/push deploy: old
-- function code ignores the new columns. NOT applied to production by this change.

alter table public.profiles
  add column if not exists pwa_installed_at timestamptz,
  add column if not exists last_seen_at timestamptz,
  add column if not exists year_card_reading_id uuid;

-- One free 2027 card per account. Keep the earliest row if duplicates exist.
delete from public.readings a
using public.readings b
where a.kind = 'special'
  and b.kind = 'special'
  and a.special_id = 'carta2027'
  and b.special_id = 'carta2027'
  and a.user_id = b.user_id
  and (a.created_at > b.created_at or (a.created_at = b.created_at and a.id > b.id));

create unique index if not exists readings_one_year_card
  on public.readings (user_id)
  where kind = 'special' and special_id = 'carta2027';

-- Record a home-screen install once. Repeat calls are a no-op.
create or replace function public.mark_pwa_install(p_user_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  stamped timestamptz;
begin
  update public.profiles
    set pwa_installed_at = coalesce(pwa_installed_at, clock_timestamp())
    where user_id = p_user_id
    returning pwa_installed_at into stamped;
  if stamped is null then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;
  return jsonb_build_object('ok', true, 'pwa_installed_at', stamped);
end $$;

revoke all on function public.mark_pwa_install(uuid) from public, anon, authenticated;
grant execute on function public.mark_pwa_install(uuid) to service_role;
