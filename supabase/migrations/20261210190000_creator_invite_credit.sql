-- Creator credit for in-app friend invites (Tyler approved 2026-12-10).
-- Problem: a person who joins through a creator's in-app "invite a friend" button gets events.ref = 'invite'
-- and profiles.invited_by = the creator's user_id. Both creator views only looked at the person's own first ref,
-- so those people earned nothing for the creator (e.g. Livia's 3 invitees: Augusto, Rita Maria, Gleidiane).
-- Change: effective ref = the person's own first non-null events.ref, unless that is 'invite' or null AND the
-- inviter's own first non-null events.ref is a real creator code (not 'invite', 'test', 'teste', 'qa-launch').
-- Then the inviter's code is used. One level only (never the inviter's inviter).
-- The inviter's ref is read straight from public.events, not from the CTE that drops report_exclusions,
-- because creators themselves are excluded (Livia is in report_exclusions).
-- Unchanged: 30%, refunds, disputes, carry-forward, 12-month window from the invitee's own first_seen,
-- per-currency, Sao Paulo month, exclusions, column names/types/order, security_invoker.
-- Shared by both markets (pt-BR and es-MX).

create or replace view public.creator_payouts with (security_invoker = true) as
WITH RECURSIVE u0 AS (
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
            CASE
               WHEN (u0.raw_ref IS NULL OR u0.raw_ref = 'invite'::text)
                AND inviter.inviter_ref IS NOT NULL
                AND inviter.inviter_ref NOT IN ('invite'::text, 'test'::text, 'teste'::text, 'qa-launch'::text)
               THEN inviter.inviter_ref
               ELSE u0.raw_ref
            END AS ref
           FROM u0
             LEFT JOIN inviter ON inviter.invitee_id = u0.user_id
        ), m AS (
         SELECT to_char(date_trunc('month'::text, (l.at AT TIME ZONE 'America/Sao_Paulo'::text)), 'YYYY-MM'::text) AS month,
            u.ref,
            l.currency,
            count(DISTINCT l.user_id) FILTER (WHERE l.kind = ANY (ARRAY['payment'::text, 'renewal'::text])) AS paying_users,
            COALESCE(sum(l.amount) FILTER (WHERE l.kind = ANY (ARRAY['payment'::text, 'renewal'::text])), 0::bigint)::numeric AS gross_c,
            COALESCE(- sum(l.amount) FILTER (WHERE l.kind = 'refund'::text), 0::bigint)::numeric AS refunds_c,
            COALESCE(- sum(l.amount) FILTER (WHERE l.kind = ANY (ARRAY['dispute'::text, 'dispute_reversal'::text])), 0::bigint)::numeric AS disputes_c,
            (sum(l.amount) - COALESCE(sum(l.fee), 0::bigint))::numeric AS net_c,
            COALESCE(sum(l.fee), 0::bigint)::numeric AS fees_c,
            count(*) FILTER (WHERE (l.kind = ANY (ARRAY['payment'::text, 'renewal'::text])) AND l.amount > 0 AND l.fee IS NULL) AS fees_pending
           FROM stripe_ledger l
             JOIN u USING (user_id)
          WHERE u.ref IS NOT NULL AND u.ref <> 'invite'::text AND l.at < (u.first_seen + '1 year'::interval)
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
    carried_out / 100.0 AS carried_out
   FROM walk
  ORDER BY month DESC, (round(GREATEST(net_c + carried_in, 0::numeric) * 0.30 / 100.0, 2)) DESC;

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
        ), m AS (
         SELECT stripe_ledger.user_id,
            sum(stripe_ledger.amount) FILTER (WHERE stripe_ledger.kind = ANY (ARRAY['payment'::text, 'renewal'::text])) AS gross,
            - sum(stripe_ledger.amount) FILTER (WHERE stripe_ledger.kind = ANY (ARRAY['refund'::text, 'dispute'::text, 'dispute_reversal'::text])) AS refunded,
            sum(stripe_ledger.amount) AS net,
            bool_or(stripe_ledger.kind = 'payment'::text AND stripe_ledger.plan = 'yearly'::text AND stripe_ledger.amount = 0) AS trial
           FROM stripe_ledger
          WHERE stripe_ledger.user_id IS NOT NULL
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
