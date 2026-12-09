-- Tags automated visitors in report_exclusions the moment they write their first event, so creator_stats,
-- creator_payouts and funnel never count them. Reads the HTTP request PostgREST is serving (user agent, IP,
-- page origin). Nothing is blocked or deleted; delete the row to bring a user back.
--   bot: crawler user agents and headless browsers, and Meta's link scanner (Meta's own IPs, normal-looking UA).
--   qa:  our own test browsers: Vercel preview URLs and Anthropic's IPs.
create or replace function public.auto_exclude_bot() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  h      json := nullif(current_setting('request.headers', true), '')::json;
  ua     text;
  origin text;
  ip_txt text;
  ip     inet;
  reason text;
begin
  if h is null or exists (select 1 from report_exclusions where user_id = new.user_id) then
    return new;
  end if;
  ua := coalesce(h->>'user-agent', '');
  origin := coalesce(h->>'origin', h->>'referer', '');
  ip_txt := coalesce(h->>'cf-connecting-ip', h->>'x-real-ip', split_part(h->>'x-forwarded-for', ',', 1));
  begin
    ip := nullif(trim(ip_txt), '')::inet;
  exception when others then
    ip := null;
  end;

  if origin ~* '-echelon-s-projects\.vercel\.app' or ip <<= '160.79.104.0/21'::inet then
    reason := 'qa';
  elsif replace(lower(ua), 'cubot', '') ~ '(bot\M|bot/|crawl|spider|slurp|headless|lighthouse|phantom|puppeteer|playwright|selenium|python|curl|wget|scrapy|httpclient|facebookexternalhit|preview)'
     or ua = ''
     or ip <<= any (array['31.13.24.0/21', '31.13.64.0/18', '66.220.144.0/20', '69.63.176.0/20', '69.171.224.0/19',
                         '157.240.0.0/16', '173.252.64.0/18', '204.15.20.0/22', '129.134.0.0/16', '185.60.216.0/22',
                         '179.60.192.0/22', '102.132.96.0/20']::inet[]) then
    reason := 'bot';
  end if;

  if reason is not null then
    insert into report_exclusions (user_id, reason, note)
    values (new.user_id, reason, left('auto: ' || coalesce(host(ip), '?') || ' ' || ua, 300))
    on conflict (user_id) do nothing;
  end if;
  return new;
exception when others then
  return new; -- reporting must never break tracking
end $$;

revoke all on function public.auto_exclude_bot() from public, anon, authenticated;

drop trigger if exists events_auto_exclude_bot on public.events;
create trigger events_auto_exclude_bot after insert on public.events
  for each row execute function public.auto_exclude_bot();
