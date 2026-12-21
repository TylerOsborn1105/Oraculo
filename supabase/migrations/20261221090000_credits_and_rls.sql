-- Atomic question / special credit grants, and RLS initplan wrappers.
-- Shared by pt-BR and es-MX. Does not change who can read which rows.
-- NOT applied to production by this change.

create or replace function public.add_question_credits(p_user_id uuid, p_n int, p_market text default 'pt-BR')
returns int
language plpgsql
security invoker
set search_path = public
as $$
declare
  n int := greatest(coalesce(p_n, 0), 0);
  market text := case when p_market = 'es-MX' then 'es-MX' else 'pt-BR' end;
  total int;
begin
  if n = 0 then
    select coalesce(bonus_questions, 0) into total from public.profiles where user_id = p_user_id;
    return coalesce(total, 0);
  end if;
  insert into public.profiles (user_id, market, bonus_questions)
  values (p_user_id, market, n)
  on conflict (user_id) do update
    set bonus_questions = coalesce(public.profiles.bonus_questions, 0) + n
  returning bonus_questions into total;
  return total;
end $$;

create or replace function public.add_gift_specials(p_user_id uuid, p_n int, p_market text default 'pt-BR')
returns int
language plpgsql
security invoker
set search_path = public
as $$
declare
  n int := greatest(coalesce(p_n, 0), 0);
  market text := case when p_market = 'es-MX' then 'es-MX' else 'pt-BR' end;
  total int;
begin
  if n = 0 then
    select coalesce(gift_specials, 0) into total from public.profiles where user_id = p_user_id;
    return coalesce(total, 0);
  end if;
  insert into public.profiles (user_id, market, gift_specials)
  values (p_user_id, market, n)
  on conflict (user_id) do update
    set gift_specials = coalesce(public.profiles.gift_specials, 0) + n
  returning gift_specials into total;
  return total;
end $$;

revoke all on function public.add_question_credits(uuid, int, text) from public, anon, authenticated;
revoke all on function public.add_gift_specials(uuid, int, text) from public, anon, authenticated;
grant execute on function public.add_question_credits(uuid, int, text) to service_role;
grant execute on function public.add_gift_specials(uuid, int, text) to service_role;

-- Evaluate auth.uid() once per statement instead of once per row.
drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for select using ((select auth.uid()) = user_id);

drop policy if exists "own readings" on public.readings;
create policy "own readings" on public.readings for select using ((select auth.uid()) = user_id);

drop policy if exists "own web entitlement" on public.web_entitlements;
create policy "own web entitlement" on public.web_entitlements for select using ((select auth.uid()) = user_id);

drop policy if exists "own web purchases" on public.web_purchases;
create policy "own web purchases" on public.web_purchases for select using ((select auth.uid()) = user_id);

drop policy if exists "insert own events" on public.events;
create policy "insert own events" on public.events for insert to authenticated with check ((select auth.uid()) = user_id);
