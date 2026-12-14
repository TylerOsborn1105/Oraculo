-- Criadores Fundadores (Tyler approved 2026-12-14). Shared by Dona Cida (pt-BR) and Dona Lupe (es-MX).
-- The first 20 creators per app are founders: 30% for 24 months (not 12) from each referred person's first visit.
-- Everyone else keeps 30% for 12 months. Slots are numbered 1-20 per app and never reused, so "restam X vagas"
-- is always true. Add one with: select add_founder('donacida', 'livia', 'note');  (service role)
-- creator_payouts: unchanged except the window and a new last column "founder". The app is read from the person's
-- first events.market (es-MX = donalupe, anything else = donacida).

create table if not exists public.creator_founders (
  app text not null check (app in ('donacida', 'donalupe')),
  code text not null check (code ~ '^[a-z0-9_-]{2,30}$'),
  slot int not null check (slot between 1 and 20),
  joined_at timestamptz not null default now(),
  note text,
  primary key (app, code),
  unique (app, slot)
);
alter table public.creator_founders enable row level security;  -- service role only
revoke all on public.creator_founders from anon, authenticated;

-- Gives the creator the next free slot (lowest unused number). Fails when all 20 are taken or the code is already a founder.
create or replace function public.add_founder(p_app text, p_code text, p_note text default null)
returns int language plpgsql as $$
declare s int;
begin
  lock table public.creator_founders in share row exclusive mode;
  if exists (select 1 from public.creator_founders where app = p_app and code = p_code) then
    raise exception '% is already a founder of %', p_code, p_app;
  end if;
  select min(n) into s from generate_series(1, 20) n
    where not exists (select 1 from public.creator_founders f where f.app = p_app and f.slot = n);
  if s is null then raise exception 'All 20 founder slots of % are taken', p_app; end if;
  insert into public.creator_founders (app, code, slot, note) values (p_app, p_code, s, p_note);
  return s;
end $$;
revoke all on function public.add_founder(text, text, text) from public, anon, authenticated;

-- Public count for the creator pages ("restam X vagas"). Returns only a number.
create or replace function public.founder_slots_left(p_app text)
returns int language sql stable security definer set search_path = public as $$
  select 20 - count(*)::int from public.creator_founders where app = p_app
$$;
revoke all on function public.founder_slots_left(text) from public;
grant execute on function public.founder_slots_left(text) to anon, authenticated;

create or replace view public.founder_slots with (security_invoker = true) as
select a.app, count(f.code) as used, 20 - count(f.code) as remaining,
  string_agg(f.slot || '. ' || f.code, ', ' order by f.slot) as founders
from (values ('donacida'), ('donalupe')) a(app)
left join public.creator_founders f on f.app = a.app
group by a.app;
revoke all on public.founder_slots from anon, authenticated;

create or replace view public.creator_payouts with (security_invoker = true) as
WITH RECURSIVE u0 AS (
         SELECT events.user_id,
            min(events.at) AS first_seen,
            (array_agg(events.ref ORDER BY events.at) FILTER (WHERE events.ref IS NOT NULL))[1] AS raw_ref,
            (array_agg(events.market ORDER BY events.at) FILTER (WHERE events.market IS NOT NULL))[1] AS market
           FROM events
          WHERE NOT (EXISTS ( SELECT 1
                   FROM report_exclusions x
                  WHERE x.user_id = events.user_id))
          GROUP BY events.user_id
        ), inviter AS (
         SELECT p.user_id AS invitee_id,
            (array_agg(ie.ref ORDER BY ie.at) FILTER (WHERE ie.ref IS NOT NULL))[1] AS inviter_ref
           FROM profiles p
             LEFT JOIN events ie ON ie.user_id = p.invited_by
          WHERE p.invited_by IS NOT NULL
          GROUP BY p.user_id
        ), u AS (
         SELECT u0.user_id,
            u0.first_seen,
            CASE
               WHEN (u0.raw_ref IS NULL OR u0.raw_ref = 'invite'::text)
                AND inviter.inviter_ref IS NOT NULL
                AND inviter.inviter_ref NOT IN ('invite'::text, 'test'::text, 'teste'::text, 'qa-launch'::text)
               THEN inviter.inviter_ref
               ELSE u0.raw_ref
            END AS ref,
            CASE WHEN u0.market = 'es-MX'::text THEN 'donalupe'::text ELSE 'donacida'::text END AS app
           FROM u0
             LEFT JOIN inviter ON inviter.invitee_id = u0.user_id
        ), uf AS (
         -- Founders (creator_founders) earn for 24 months from each person's first visit; everyone else 12.
         SELECT u.user_id, u.first_seen, u.ref,
            (f.code IS NOT NULL) AS founder
           FROM u
             LEFT JOIN creator_founders f ON f.app = u.app AND f.code = u.ref
        ), m AS (
         SELECT to_char(date_trunc('month'::text, (l.at AT TIME ZONE 'America/Sao_Paulo'::text)), 'YYYY-MM'::text) AS month,
            u.ref,
            l.currency,
            bool_or(u.founder) AS founder,
            count(DISTINCT l.user_id) FILTER (WHERE l.kind = ANY (ARRAY['payment'::text, 'renewal'::text])) AS paying_users,
            COALESCE(sum(l.amount) FILTER (WHERE l.kind = ANY (ARRAY['payment'::text, 'renewal'::text])), 0::bigint)::numeric AS gross_c,
            COALESCE(- sum(l.amount) FILTER (WHERE l.kind = 'refund'::text), 0::bigint)::numeric AS refunds_c,
            COALESCE(- sum(l.amount) FILTER (WHERE l.kind = ANY (ARRAY['dispute'::text, 'dispute_reversal'::text])), 0::bigint)::numeric AS disputes_c,
            (sum(l.amount) - COALESCE(sum(l.fee), 0::bigint))::numeric AS net_c,
            COALESCE(sum(l.fee), 0::bigint)::numeric AS fees_c,
            count(*) FILTER (WHERE (l.kind = ANY (ARRAY['payment'::text, 'renewal'::text])) AND l.amount > 0 AND l.fee IS NULL) AS fees_pending
           FROM stripe_ledger l
             JOIN uf u USING (user_id)
          WHERE u.ref IS NOT NULL AND u.ref <> 'invite'::text
            AND l.at < (u.first_seen + CASE WHEN u.founder THEN '2 years'::interval ELSE '1 year'::interval END)
          GROUP BY (to_char(date_trunc('month'::text, (l.at AT TIME ZONE 'America/Sao_Paulo'::text)), 'YYYY-MM'::text)), u.ref, l.currency
        ), seq AS (
         SELECT m.month,
            m.ref,
            m.currency,
            m.paying_users,
            m.gross_c,
            m.refunds_c,
            m.disputes_c,
            m.net_c,
            m.fees_c,
            m.fees_pending,
            m.founder,
            row_number() OVER (PARTITION BY m.ref, m.currency ORDER BY m.month) AS rn
           FROM m
        ), walk AS (
         SELECT seq.month,
            seq.ref,
            seq.currency,
            seq.paying_users,
            seq.gross_c,
            seq.refunds_c,
            seq.disputes_c,
            seq.net_c,
            seq.fees_c,
            seq.fees_pending,
            seq.founder,
            seq.rn,
            0::numeric AS carried_in,
            LEAST(0::numeric, seq.net_c) AS carried_out
           FROM seq
          WHERE seq.rn = 1
        UNION ALL
         SELECT s.month,
            s.ref,
            s.currency,
            s.paying_users,
            s.gross_c,
            s.refunds_c,
            s.disputes_c,
            s.net_c,
            s.fees_c,
            s.fees_pending,
            s.founder,
            s.rn,
            w.carried_out,
            LEAST(0::numeric, s.net_c + w.carried_out) AS "least"
           FROM seq s
             JOIN walk w ON s.ref = w.ref AND s.currency = w.currency AND s.rn = (w.rn + 1)
        )
 SELECT month,
    ref,
    currency,
    paying_users,
    gross_c / 100.0 AS gross,
    refunds_c / 100.0 AS refunds,
    net_c / 100.0 AS net,
    round(GREATEST(net_c + carried_in, 0::numeric) * 0.30 / 100.0, 2) AS payout,
    fees_c / 100.0 AS fees,
    fees_pending,
    disputes_c / 100.0 AS disputes,
    carried_in / 100.0 AS carried_in,
    carried_out / 100.0 AS carried_out,
    founder
   FROM walk
  ORDER BY month DESC, (round(GREATEST(net_c + carried_in, 0::numeric) * 0.30 / 100.0, 2)) DESC;

