-- Split creator and funnel reports by market and currency.
-- creator_stats keeps the same column names Brazil dashboards already read.
-- Money in that view is BRL only, and users are pt-BR (or unset, treated as
-- Brazil). Mexico is exposed on the new creator_stats_market view.
-- funnel is unchanged; funnel_market adds the market column.
-- NOT applied to production by this change.

create or replace view public.creator_stats with (security_invoker = true) as
WITH u0 AS (
         SELECT events.user_id,
            min(events.at) AS first_seen,
            (array_agg(events.ref ORDER BY events.at) FILTER (WHERE events.ref IS NOT NULL))[1] AS raw_ref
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
            COALESCE(CASE
               WHEN (u0.raw_ref IS NULL OR u0.raw_ref = 'invite'::text)
                AND inviter.inviter_ref IS NOT NULL
                AND inviter.inviter_ref NOT IN ('invite'::text, 'test'::text, 'teste'::text, 'qa-launch'::text)
               THEN inviter.inviter_ref
               ELSE u0.raw_ref
            END, '(organic)'::text) AS ref
           FROM u0
             LEFT JOIN inviter ON inviter.invitee_id = u0.user_id
             LEFT JOIN profiles p ON p.user_id = u0.user_id
          WHERE coalesce(p.market, 'pt-BR') = 'pt-BR'
        ), m AS (
         SELECT stripe_ledger.user_id,
            sum(stripe_ledger.amount) FILTER (WHERE stripe_ledger.kind = ANY (ARRAY['payment'::text, 'renewal'::text])) AS gross,
            - sum(stripe_ledger.amount) FILTER (WHERE stripe_ledger.kind = ANY (ARRAY['refund'::text, 'dispute'::text, 'dispute_reversal'::text])) AS refunded,
            sum(stripe_ledger.amount) AS net,
            bool_or(stripe_ledger.kind = 'payment'::text AND stripe_ledger.plan = 'yearly'::text AND stripe_ledger.amount = 0) AS trial
           FROM stripe_ledger
          WHERE stripe_ledger.user_id IS NOT NULL
            AND lower(stripe_ledger.currency) = 'brl'
          GROUP BY stripe_ledger.user_id
        )
 SELECT u.ref,
    count(*) AS users,
    count(*) FILTER (WHERE (EXISTS ( SELECT 1
           FROM readings r
          WHERE r.user_id = u.user_id AND r.kind = 'ask'::text))) AS first_reading,
    count(*) FILTER (WHERE (EXISTS ( SELECT 1
           FROM events e
          WHERE e.user_id = u.user_id AND e.name = 'paywall_view'::text))) AS saw_paywall,
    count(*) FILTER (WHERE (EXISTS ( SELECT 1
           FROM events e
          WHERE e.user_id = u.user_id AND e.name = 'checkout_start'::text))) AS started_checkout,
    count(*) FILTER (WHERE m.trial) AS trials,
    count(*) FILTER (WHERE m.net > 0) AS buyers,
    COALESCE(sum(m.gross), 0::numeric) / 100.0 AS gross_brl,
    COALESCE(sum(m.refunded), 0::numeric) / 100.0 AS refunded_brl,
    COALESCE(sum(m.net), 0::numeric) / 100.0 AS revenue_brl,
    round(100.0 * count(*) FILTER (WHERE m.net > 0)::numeric / NULLIF(count(*), 0)::numeric, 2) AS pay_pct
   FROM u
     LEFT JOIN m USING (user_id)
  GROUP BY u.ref
  ORDER BY (count(*)) DESC;

create or replace view public.creator_stats_market with (security_invoker = true) as
WITH u0 AS (
         SELECT events.user_id,
            min(events.at) AS first_seen,
            (array_agg(events.ref ORDER BY events.at) FILTER (WHERE events.ref IS NOT NULL))[1] AS raw_ref,
            (array_agg(events.market ORDER BY events.at) FILTER (WHERE events.market IS NOT NULL))[1] AS event_market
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
            COALESCE(p.market, u0.event_market, 'pt-BR') AS market,
            COALESCE(CASE
               WHEN (u0.raw_ref IS NULL OR u0.raw_ref = 'invite'::text)
                AND inviter.inviter_ref IS NOT NULL
                AND inviter.inviter_ref NOT IN ('invite'::text, 'test'::text, 'teste'::text, 'qa-launch'::text)
               THEN inviter.inviter_ref
               ELSE u0.raw_ref
            END, '(organic)'::text) AS ref
           FROM u0
             LEFT JOIN inviter ON inviter.invitee_id = u0.user_id
             LEFT JOIN profiles p ON p.user_id = u0.user_id
        ), m AS (
         SELECT stripe_ledger.user_id,
            lower(stripe_ledger.currency) AS currency,
            sum(stripe_ledger.amount) FILTER (WHERE stripe_ledger.kind = ANY (ARRAY['payment'::text, 'renewal'::text])) AS gross,
            - sum(stripe_ledger.amount) FILTER (WHERE stripe_ledger.kind = ANY (ARRAY['refund'::text, 'dispute'::text, 'dispute_reversal'::text])) AS refunded,
            sum(stripe_ledger.amount) AS net,
            bool_or(stripe_ledger.kind = 'payment'::text AND stripe_ledger.plan = 'yearly'::text AND stripe_ledger.amount = 0) AS trial
           FROM stripe_ledger
          WHERE stripe_ledger.user_id IS NOT NULL
          GROUP BY stripe_ledger.user_id, lower(stripe_ledger.currency)
        )
 SELECT u.ref,
    u.market,
    coalesce(m.currency, CASE WHEN u.market = 'es-MX' THEN 'mxn' ELSE 'brl' END) AS currency,
    count(*) AS users,
    count(*) FILTER (WHERE (EXISTS ( SELECT 1
           FROM readings r
          WHERE r.user_id = u.user_id AND r.kind = 'ask'::text))) AS first_reading,
    count(*) FILTER (WHERE (EXISTS ( SELECT 1
           FROM events e
          WHERE e.user_id = u.user_id AND e.name = 'paywall_view'::text))) AS saw_paywall,
    count(*) FILTER (WHERE (EXISTS ( SELECT 1
           FROM events e
          WHERE e.user_id = u.user_id AND e.name = 'checkout_start'::text))) AS started_checkout,
    count(*) FILTER (WHERE m.trial) AS trials,
    count(*) FILTER (WHERE m.net > 0) AS buyers,
    COALESCE(sum(m.gross), 0::numeric) / 100.0 AS gross,
    COALESCE(sum(m.refunded), 0::numeric) / 100.0 AS refunded,
    COALESCE(sum(m.net), 0::numeric) / 100.0 AS revenue,
    round(100.0 * count(*) FILTER (WHERE m.net > 0)::numeric / NULLIF(count(*), 0)::numeric, 2) AS pay_pct
   FROM u
     LEFT JOIN m USING (user_id)
  GROUP BY u.ref, u.market, coalesce(m.currency, CASE WHEN u.market = 'es-MX' THEN 'mxn' ELSE 'brl' END)
  ORDER BY (count(*)) DESC;

create or replace view public.funnel_market with (security_invoker = true) as
select coalesce(market, 'pt-BR') as market, name, props->>'step' as step, count(distinct user_id) as users
from public.events
where not exists (select 1 from public.report_exclusions x where x.user_id = events.user_id)
group by coalesce(market, 'pt-BR'), name, props->>'step'
order by users desc;

revoke all on public.creator_stats from anon, authenticated;
revoke all on public.creator_stats_market from anon, authenticated;
revoke all on public.funnel from anon, authenticated;
revoke all on public.funnel_market from anon, authenticated;
