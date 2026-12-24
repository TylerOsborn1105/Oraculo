-- Doña Lupe for US Spanish speakers (es-US, USD). Additive: Brazil and Mexico rows read the same as before.
alter table public.app_feedback drop constraint if exists app_feedback_market_check;
alter table public.app_feedback add constraint app_feedback_market_check check (market in ('pt-BR', 'es-MX', 'es-US'));

do $$
declare
  f regprocedure;
  def text;
  fixed text;
begin
  -- A paid pack bought before the first profile row exists must create that row in the right market.
  foreach f in array array['public.add_question_credits(uuid,int,text)'::regprocedure, 'public.add_gift_specials(uuid,int,text)'::regprocedure] loop
    def := pg_get_functiondef(f);
    fixed := replace(def, 'case when p_market = ''es-MX'' then ''es-MX'' else ''pt-BR'' end',
                          'case when p_market in (''es-MX'', ''es-US'') then p_market else ''pt-BR'' end');
    if fixed = def and position('es-US' in def) = 0 then raise exception 'market line not found in %', f; end if;
    execute fixed;
  end loop;

  -- Default currency for people who have not paid.
  def := pg_get_viewdef('public.creator_stats_market'::regclass);
  fixed := replace(def, 'WHEN (u.market = ''es-MX''::text) THEN ''mxn''::text',
                        'WHEN (u.market = ''es-MX''::text) THEN ''mxn''::text WHEN (u.market = ''es-US''::text) THEN ''usd''::text');
  if fixed = def then raise exception 'currency line not found in creator_stats_market'; end if;
  if position('es-US' in def) = 0 then
    execute 'create or replace view public.creator_stats_market with (security_invoker = true) as ' || fixed;
  end if;

  -- US buyers belong to the donalupe app, so its founder creators keep their 24 months.
  def := pg_get_viewdef('public.creator_payouts'::regclass);
  fixed := replace(def, '(u0.market = ''es-MX''::text)', '(u0.market = ANY (ARRAY[''es-MX''::text, ''es-US''::text]))');
  if fixed = def and position('es-US' in def) = 0 then raise exception 'app line not found in creator_payouts'; end if;
  execute 'create or replace view public.creator_payouts with (security_invoker = true) as ' || fixed;
end $$;

revoke all on public.creator_stats_market from anon, authenticated;
revoke all on public.creator_payouts from anon, authenticated;
