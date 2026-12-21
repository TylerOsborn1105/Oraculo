-- One automatic 1-day streak save per rolling 7-day window, for personal and
-- shared streaks. Shared updates lock both profile rows. Safe to apply before
-- the matching `reading` / `push` deploy: old function code keeps working.
-- NOT applied to production by this change.

alter table public.profiles
  add column if not exists streak_save_on date,
  add column if not exists shared_save_on date;

create or replace function public.streak_save_available(p_last date, p_today date)
returns boolean
language sql
immutable
as $$
  select p_last is null or (p_today - p_last) >= 7;
$$;

create or replace function public.daily_gift_for(p_day int)
returns text
language sql
immutable
as $$
  select case
    when p_day in (3, 14, 21) then 'question'
    when p_day = 7 or (p_day >= 30 and p_day % 30 = 0) then 'special'
    else null
  end;
$$;

-- Finish today's daily card and apply the streak (including a 1-day save)
-- under the same row lock PR #36 already uses for the draw claim.
create or replace function public.complete_daily_draw(
  p_user_id uuid,
  p_today date,
  p_yesterday date,
  p_day_before date,
  p_reading_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  r public.profiles;
  gap int;
  new_streak int;
  used_save boolean := false;
  gift text;
  available boolean;
begin
  select * into r from public.profiles where user_id = p_user_id for update;
  if not found then
    return jsonb_build_object('ok', false);
  end if;
  if r.daily_date = p_today and r.daily_reading_id is not null then
    return jsonb_build_object(
      'ok', true,
      'kept', r.daily_reading_id,
      'streak', coalesce(r.streak, 0),
      'gift', null,
      'saved', false,
      'save_available', public.streak_save_available(r.streak_save_on, p_today)
    );
  end if;

  available := public.streak_save_available(r.streak_save_on, p_today);
  if r.daily_date is null then
    new_streak := 1;
  else
    gap := p_today - r.daily_date;
    if gap <= 0 then
      new_streak := greatest(coalesce(r.streak, 0), 1);
    elsif gap = 1 or r.daily_date = p_yesterday then
      new_streak := coalesce(r.streak, 0) + 1;
    elsif (gap = 2 or r.daily_date = p_day_before)
          and coalesce(r.streak, 0) >= 2
          and available then
      new_streak := coalesce(r.streak, 0) + 1;
      used_save := true;
    else
      new_streak := 1;
    end if;
  end if;

  gift := public.daily_gift_for(new_streak);

  update public.profiles set
    daily_date = p_today,
    daily_reading_id = p_reading_id,
    streak = new_streak,
    best_streak = greatest(new_streak, coalesce(best_streak, 0)),
    bonus_questions = coalesce(bonus_questions, 0) + case when gift = 'question' then 1 else 0 end,
    gift_specials = coalesce(gift_specials, 0) + case when gift = 'special' then 1 else 0 end,
    streak_save_on = case when used_save then p_today else streak_save_on end,
    daily_claim_date = null,
    daily_claim_at = null
  where user_id = p_user_id;

  return jsonb_build_object(
    'ok', true,
    'kept', p_reading_id,
    'streak', new_streak,
    'gift', gift,
    'saved', used_save,
    'save_available', case when used_save then false else available end
  );
end $$;

-- Reconcile the joint streak under locks on both profiles (stable uuid order).
create or replace function public.reconcile_shared_streak(
  p_user_id uuid,
  p_today date,
  p_yesterday date,
  p_day_before date
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  me public.profiles;
  partner public.profiles;
  partner_id uuid;
  first_id uuid;
  second_id uuid;
  last_d date;
  stored int;
  save_on date;
  available boolean;
  consecutive boolean;
  grace_hold boolean;
  prior_alive boolean;
  streak int;
  write_day boolean := false;
  used_save boolean := false;
  me_today boolean;
  partner_today boolean;
  showing int;
begin
  select * into me from public.profiles where user_id = p_user_id;
  if not found or me.streak_partner is null then
    return null;
  end if;
  partner_id := me.streak_partner;

  if p_user_id < partner_id then
    first_id := p_user_id;
    second_id := partner_id;
  else
    first_id := partner_id;
    second_id := p_user_id;
  end if;

  perform 1 from public.profiles where user_id = first_id for update;
  perform 1 from public.profiles where user_id = second_id for update;

  select * into me from public.profiles where user_id = p_user_id;
  select * into partner from public.profiles where user_id = partner_id;
  if not found or partner.streak_partner is distinct from p_user_id then
    return null;
  end if;

  me_today := me.daily_date = p_today;
  partner_today := partner.daily_date = p_today;
  stored := greatest(coalesce(partner.shared_streak, 0), coalesce(me.shared_streak, 0));
  last_d := case
    when partner.shared_last is null then me.shared_last
    when me.shared_last is null then partner.shared_last
    when partner.shared_last > me.shared_last then partner.shared_last
    else me.shared_last
  end;
  save_on := case
    when partner.shared_save_on is null then me.shared_save_on
    when me.shared_save_on is null then partner.shared_save_on
    when partner.shared_save_on > me.shared_save_on then partner.shared_save_on
    else me.shared_save_on
  end;
  available := public.streak_save_available(save_on, p_today);
  consecutive := last_d = p_today or last_d = p_yesterday;
  grace_hold := last_d = p_day_before and stored >= 2 and available;
  prior_alive := consecutive or grace_hold;
  streak := case when prior_alive then stored else 0 end;

  if me_today and partner_today and last_d is distinct from p_today then
    if last_d = p_yesterday then
      streak := streak + 1;
    elsif last_d = p_day_before and stored >= 2 and available then
      streak := stored + 1;
      used_save := true;
    else
      streak := 1;
    end if;
    last_d := p_today;
    write_day := true;
    update public.profiles set
      shared_streak = streak,
      shared_last = last_d,
      shared_save_on = case when used_save then p_today else shared_save_on end
    where user_id in (p_user_id, partner_id);
  end if;

  showing := case
    when last_d = p_today or last_d = p_yesterday then streak
    when last_d = p_day_before and streak >= 2 and available then streak
    else 0
  end;

  return jsonb_build_object(
    'partnerName', partner.first_name,
    'streak', showing,
    'meToday', me_today,
    'partnerToday', partner_today,
    'nudge', partner_today and not me_today,
    'waiting', me_today and not partner_today,
    'both', me_today and partner_today,
    'broken', stored > 0 and not prior_alive and not (me_today and partner_today),
    'saved', used_save,
    'saveAvailable', case when used_save then false else available end,
    'savePending', (not write_day) and last_d = p_day_before and showing >= 2 and available,
    'lastDate', last_d
  );
end $$;

revoke all on function public.streak_save_available(date, date) from public, anon, authenticated;
revoke all on function public.daily_gift_for(int) from public, anon, authenticated;
revoke all on function public.complete_daily_draw(uuid, date, date, date, uuid) from public, anon, authenticated;
revoke all on function public.reconcile_shared_streak(uuid, date, date, date) from public, anon, authenticated;

grant execute on function public.streak_save_available(date, date) to service_role;
grant execute on function public.daily_gift_for(int) to service_role;
grant execute on function public.complete_daily_draw(uuid, date, date, date, uuid) to service_role;
grant execute on function public.reconcile_shared_streak(uuid, date, date, date) to service_role;
