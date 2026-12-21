-- Atomic reading credits, one 2027 spread per person, looser per-IP caps, and
-- cheaper rate-limit cleanup. Shared by pt-BR and es-MX. Safe to apply before
-- the matching `reading` deploy: old function code keeps working, new code
-- needs these RPCs.
-- NOT applied to production by this change.

-- Daily draw claim: one in-flight daily card per person, without marking the
-- day done until the reading exists.
alter table public.profiles
  add column if not exists daily_claim_date date,
  add column if not exists daily_claim_at timestamptz;

-- One free 2027 spread per account. Existing duplicates (none expected) keep
-- the earliest row so the unique index can be created.
delete from public.readings a
using public.readings b
where a.kind = 'special'
  and b.kind = 'special'
  and a.special_id = 'previsao2027'
  and b.special_id = 'previsao2027'
  and a.user_id = b.user_id
  and (a.created_at > b.created_at or (a.created_at = b.created_at and a.id > b.id));

create unique index if not exists readings_one_year_forecast
  on public.readings (user_id)
  where kind = 'special' and special_id = 'previsao2027';

-- Spend one free question, or one bonus question, under a row lock.
create or replace function public.consume_ask_credit(p_user_id uuid, p_free_limit int)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  r public.profiles;
  free_lim int := greatest(coalesce(p_free_limit, 1), 0);
begin
  select * into r from public.profiles where user_id = p_user_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;
  if r.free_questions_used < free_lim then
    update public.profiles
      set free_questions_used = r.free_questions_used + 1
      where user_id = p_user_id;
    return jsonb_build_object(
      'ok', true,
      'used_bonus', false,
      'free_questions_used', r.free_questions_used + 1,
      'bonus_questions', coalesce(r.bonus_questions, 0)
    );
  end if;
  if coalesce(r.bonus_questions, 0) > 0 then
    update public.profiles
      set bonus_questions = r.bonus_questions - 1
      where user_id = p_user_id;
    return jsonb_build_object(
      'ok', true,
      'used_bonus', true,
      'free_questions_used', r.free_questions_used,
      'bonus_questions', r.bonus_questions - 1
    );
  end if;
  return jsonb_build_object('ok', false, 'reason', 'limit');
end $$;

create or replace function public.refund_ask_credit(p_user_id uuid, p_used_bonus boolean)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if p_used_bonus then
    update public.profiles
      set bonus_questions = coalesce(bonus_questions, 0) + 1
      where user_id = p_user_id;
  else
    update public.profiles
      set free_questions_used = greatest(free_questions_used - 1, 0)
      where user_id = p_user_id;
  end if;
end $$;

create or replace function public.consume_gift_special(p_user_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  n int;
begin
  update public.profiles
    set gift_specials = gift_specials - 1
    where user_id = p_user_id and coalesce(gift_specials, 0) > 0
    returning gift_specials into n;
  if not found then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object('ok', true, 'gift_specials', n);
end $$;

create or replace function public.refund_gift_special(p_user_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  update public.profiles
    set gift_specials = coalesce(gift_specials, 0) + 1
    where user_id = p_user_id;
end $$;

-- Claim today's daily draw. A stale claim (crash / timeout) can be taken again
-- after 90 seconds so a hung isolate never locks the person out of the day.
create or replace function public.claim_daily_draw(p_user_id uuid, p_today date)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  r public.profiles;
  now_ts timestamptz := clock_timestamp();
begin
  select * into r from public.profiles where user_id = p_user_id for update;
  if not found then
    return jsonb_build_object('status', 'missing');
  end if;
  if r.daily_date = p_today and r.daily_reading_id is not null then
    return jsonb_build_object('status', 'cached', 'reading_id', r.daily_reading_id, 'streak', coalesce(r.streak, 0));
  end if;
  if r.daily_claim_date = p_today
     and r.daily_claim_at is not null
     and r.daily_claim_at > now_ts - interval '90 seconds'
     and (r.daily_date is distinct from p_today or r.daily_reading_id is null) then
    return jsonb_build_object('status', 'busy');
  end if;
  update public.profiles
    set daily_claim_date = p_today, daily_claim_at = now_ts
    where user_id = p_user_id;
  return jsonb_build_object(
    'status', 'claimed',
    'prev_daily_date', r.daily_date,
    'streak', coalesce(r.streak, 0),
    'best_streak', coalesce(r.best_streak, 0),
    'bonus_questions', coalesce(r.bonus_questions, 0),
    'gift_specials', coalesce(r.gift_specials, 0)
  );
end $$;

create or replace function public.finalize_daily_draw(
  p_user_id uuid,
  p_today date,
  p_reading_id uuid,
  p_streak int,
  p_gift text
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  r public.profiles;
begin
  select * into r from public.profiles where user_id = p_user_id for update;
  if not found then
    return jsonb_build_object('ok', false);
  end if;
  -- Another request already finished today's card: keep that one.
  if r.daily_date = p_today and r.daily_reading_id is not null then
    return jsonb_build_object('ok', true, 'kept', r.daily_reading_id, 'streak', coalesce(r.streak, 0));
  end if;
  update public.profiles set
    daily_date = p_today,
    daily_reading_id = p_reading_id,
    streak = p_streak,
    best_streak = greatest(p_streak, coalesce(best_streak, 0)),
    bonus_questions = coalesce(bonus_questions, 0) + case when p_gift = 'question' then 1 else 0 end,
    gift_specials = coalesce(gift_specials, 0) + case when p_gift = 'special' then 1 else 0 end,
    daily_claim_date = null,
    daily_claim_at = null
  where user_id = p_user_id;
  return jsonb_build_object('ok', true, 'kept', p_reading_id, 'streak', p_streak);
end $$;

create or replace function public.release_daily_claim(p_user_id uuid, p_today date)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  update public.profiles
    set daily_claim_date = null, daily_claim_at = null
    where user_id = p_user_id
      and daily_claim_date = p_today
      and (daily_date is distinct from p_today or daily_reading_id is null);
end $$;

create or replace function public.claim_invite_bonus(p_user_id uuid, p_inviter uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  r public.profiles;
begin
  update public.profiles
    set invited_by = p_inviter,
        bonus_questions = coalesce(bonus_questions, 0) + 1
    where user_id = p_user_id and invited_by is null
    returning * into r;
  if not found then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object('ok', true, 'bonus_questions', r.bonus_questions);
end $$;

create or replace function public.reward_inviter_once(p_invitee uuid, p_inviter uuid, p_cap int)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  marked uuid;
  recent int;
begin
  update public.profiles
    set invite_rewarded_at = now()
    where user_id = p_invitee and invite_rewarded_at is null and invited_by = p_inviter
    returning user_id into marked;
  if marked is null then
    return jsonb_build_object('ok', false);
  end if;
  select count(*) into recent
    from public.profiles
    where invited_by = p_inviter
      and invite_rewarded_at >= now() - interval '30 days';
  if recent > greatest(coalesce(p_cap, 10), 0) then
    return jsonb_build_object('ok', true, 'capped', true);
  end if;
  update public.profiles
    set gift_specials = coalesce(gift_specials, 0) + 1
    where user_id = p_inviter;
  return jsonb_build_object('ok', true, 'capped', false);
end $$;

-- Looser defaults for carrier CGNAT, env still overrides via RPC args.
-- Cleanup runs on about 2% of checks instead of every hot-path call.
create or replace function public.check_reading_ip_rate(
  p_ip_hash text,
  p_burst int default 60,
  p_hour int default 400,
  p_day int default 2000
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  r public.reading_ip_rate;
  now_ts timestamptz := clock_timestamp();
  burst int := greatest(coalesce(p_burst, 60), 1);
  hour_lim int := greatest(coalesce(p_hour, 400), 1);
  day_lim int := greatest(coalesce(p_day, 2000), 1);
  retry int := 60;
begin
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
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
    if random() < 0.02 then
      delete from public.reading_ip_rate where updated_at < now_ts - interval '26 hours';
    end if;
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

  if random() < 0.02 then
    delete from public.reading_ip_rate where updated_at < now_ts - interval '26 hours';
  end if;

  return jsonb_build_object('allowed', true);
end $$;

-- Give back one counted hit when the AI call failed, so a timeout does not
-- burn the person's (or a CGNAT neighbour's) quota.
create or replace function public.refund_reading_ip_rate(p_ip_hash text)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    return;
  end if;
  update public.reading_ip_rate set
    minute_count = greatest(minute_count - 1, 0),
    hour_count = greatest(hour_count - 1, 0),
    day_count = greatest(day_count - 1, 0),
    updated_at = clock_timestamp()
  where ip_hash = p_ip_hash;
end $$;

revoke all on function public.consume_ask_credit(uuid, int) from public, anon, authenticated;
revoke all on function public.refund_ask_credit(uuid, boolean) from public, anon, authenticated;
revoke all on function public.consume_gift_special(uuid) from public, anon, authenticated;
revoke all on function public.refund_gift_special(uuid) from public, anon, authenticated;
revoke all on function public.claim_daily_draw(uuid, date) from public, anon, authenticated;
revoke all on function public.finalize_daily_draw(uuid, date, uuid, int, text) from public, anon, authenticated;
revoke all on function public.release_daily_claim(uuid, date) from public, anon, authenticated;
revoke all on function public.claim_invite_bonus(uuid, uuid) from public, anon, authenticated;
revoke all on function public.reward_inviter_once(uuid, uuid, int) from public, anon, authenticated;
revoke all on function public.check_reading_ip_rate(text, int, int, int) from public, anon, authenticated;
revoke all on function public.refund_reading_ip_rate(text) from public, anon, authenticated;

grant execute on function public.consume_ask_credit(uuid, int) to service_role;
grant execute on function public.refund_ask_credit(uuid, boolean) to service_role;
grant execute on function public.consume_gift_special(uuid) to service_role;
grant execute on function public.refund_gift_special(uuid) to service_role;
grant execute on function public.claim_daily_draw(uuid, date) to service_role;
grant execute on function public.finalize_daily_draw(uuid, date, uuid, int, text) to service_role;
grant execute on function public.release_daily_claim(uuid, date) to service_role;
grant execute on function public.claim_invite_bonus(uuid, uuid) to service_role;
grant execute on function public.reward_inviter_once(uuid, uuid, int) to service_role;
grant execute on function public.check_reading_ip_rate(text, int, int, int) to service_role;
grant execute on function public.refund_reading_ip_rate(text) to service_role;
