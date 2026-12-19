-- Per-IP rate limit for free/anonymous `reading` AI calls. The Edge Function hashes
-- the client IP (SHA-256 + salt) before calling this RPC, so raw addresses never
-- land in Postgres. Paid / Premium / credited / creator-comped users skip the
-- check in the function. RLS is on and there are no policies: anon/authenticated
-- cannot read or write. The RPC is executable by service_role only.
-- Old rows are deleted inside the RPC so the table stays tiny.
-- NOT applied to production by this change. Apply this file, THEN deploy `reading`.

create table if not exists public.reading_ip_rate (
  ip_hash text primary key check (ip_hash ~ '^[0-9a-f]{64}$'),
  minute_start timestamptz not null,
  minute_count int not null default 0 check (minute_count >= 0),
  hour_start timestamptz not null,
  hour_count int not null default 0 check (hour_count >= 0),
  day_start timestamptz not null,
  day_count int not null default 0 check (day_count >= 0),
  updated_at timestamptz not null default now()
);

create index if not exists reading_ip_rate_updated_at_idx on public.reading_ip_rate (updated_at);

alter table public.reading_ip_rate enable row level security;

revoke all on table public.reading_ip_rate from public, anon, authenticated;
grant select, insert, update, delete on table public.reading_ip_rate to service_role;

-- Atomic rolling windows: 12/min burst, 40/hour, 120/24h by default.
-- Returns { allowed: true } or { allowed: false, retry_after: seconds }.
-- SECURITY INVOKER: only service_role may execute, and that role already bypasses RLS.
create or replace function public.check_reading_ip_rate(
  p_ip_hash text,
  p_burst int default 12,
  p_hour int default 40,
  p_day int default 120
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  r public.reading_ip_rate;
  now_ts timestamptz := clock_timestamp();
  burst int := greatest(coalesce(p_burst, 12), 1);
  hour_lim int := greatest(coalesce(p_hour, 40), 1);
  day_lim int := greatest(coalesce(p_day, 120), 1);
  retry int := 60;
begin
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    -- Bad input: fail open so a hash bug never blocks a real user.
    return jsonb_build_object('allowed', true, 'skipped', true);
  end if;

  insert into public.reading_ip_rate (
    ip_hash, minute_start, minute_count, hour_start, hour_count, day_start, day_count, updated_at
  ) values (
    p_ip_hash, now_ts, 0, now_ts, 0, now_ts, 0, now_ts
  )
  on conflict (ip_hash) do nothing;

  select * into r from public.reading_ip_rate where ip_hash = p_ip_hash for update;

  if r.minute_start <= now_ts - interval '1 minute' then
    r.minute_start := now_ts;
    r.minute_count := 0;
  end if;
  if r.hour_start <= now_ts - interval '1 hour' then
    r.hour_start := now_ts;
    r.hour_count := 0;
  end if;
  if r.day_start <= now_ts - interval '24 hours' then
    r.day_start := now_ts;
    r.day_count := 0;
  end if;

  if r.minute_count >= burst then
    retry := greatest(1, ceil(extract(epoch from (r.minute_start + interval '1 minute' - now_ts)))::int);
  elsif r.hour_count >= hour_lim then
    retry := greatest(1, ceil(extract(epoch from (r.hour_start + interval '1 hour' - now_ts)))::int);
  elsif r.day_count >= day_lim then
    retry := greatest(1, ceil(extract(epoch from (r.day_start + interval '24 hours' - now_ts)))::int);
  end if;

  if r.minute_count >= burst or r.hour_count >= hour_lim or r.day_count >= day_lim then
    update public.reading_ip_rate set
      minute_start = r.minute_start,
      minute_count = r.minute_count,
      hour_start = r.hour_start,
      hour_count = r.hour_count,
      day_start = r.day_start,
      day_count = r.day_count,
      updated_at = now_ts
    where ip_hash = p_ip_hash;
    delete from public.reading_ip_rate where updated_at < now_ts - interval '26 hours';
    return jsonb_build_object('allowed', false, 'retry_after', retry);
  end if;

  update public.reading_ip_rate set
    minute_start = r.minute_start,
    minute_count = r.minute_count + 1,
    hour_start = r.hour_start,
    hour_count = r.hour_count + 1,
    day_start = r.day_start,
    day_count = r.day_count + 1,
    updated_at = now_ts
  where ip_hash = p_ip_hash;

  -- Keep only hashes seen in the last 26 hours.
  delete from public.reading_ip_rate where updated_at < now_ts - interval '26 hours';

  return jsonb_build_object('allowed', true);
end $$;

revoke all on function public.check_reading_ip_rate(text, int, int, int) from public, anon, authenticated;
grant execute on function public.check_reading_ip_rate(text, int, int, int) to service_role;
