-- SQL-only test for creator_payouts carry-forward, refunds and disputes. Safe to run on production:
-- everything happens inside one transaction that ends in ROLLBACK. Expect "ALL CLAWBACK CHECKS PASSED".
begin;

-- fixtures: two creators, 4 users. Everything below is rolled back.
insert into auth.users (id) values
 ('aaaaaaaa-0000-0000-0000-000000000001'), ('aaaaaaaa-0000-0000-0000-000000000002'),
 ('aaaaaaaa-0000-0000-0000-000000000003'), ('aaaaaaaa-0000-0000-0000-000000000004');
insert into public.events (user_id, at, name, ref) values
 ('aaaaaaaa-0000-0000-0000-000000000001', '2026-01-02 12:00+00', 'open', 'zz_clawback'),
 ('aaaaaaaa-0000-0000-0000-000000000002', '2026-01-02 12:00+00', 'open', 'zz_clawback'),
 ('aaaaaaaa-0000-0000-0000-000000000003', '2026-01-02 12:00+00', 'open', 'zz_clawback'),
 ('aaaaaaaa-0000-0000-0000-000000000004', '2026-01-02 12:00+00', 'open', 'zz_plain');
-- Jan: three R$100 payments, R$5 fee each. Net 285,00 -> payout 85,50
insert into public.stripe_ledger (id, user_id, kind, plan, amount, currency, at, fee) values
 ('t_p1', 'aaaaaaaa-0000-0000-0000-000000000001', 'payment', 'pass_year', 10000, 'brl', '2026-01-10 12:00+00', 500),
 ('t_p2', 'aaaaaaaa-0000-0000-0000-000000000002', 'payment', 'pass_year', 10000, 'brl', '2026-01-11 12:00+00', 500),
 ('t_p3', 'aaaaaaaa-0000-0000-0000-000000000003', 'payment', 'pass_year', 10000, 'brl', '2026-01-12 12:00+00', 500),
-- Feb: user 1 refunds R$100 (later month than the payment). Net -100,00 -> payout 0, deficit 100,00 carried
 ('t_r1', 'aaaaaaaa-0000-0000-0000-000000000001', 'refund', null, -10000, 'brl', '2026-02-10 12:00+00', null),
-- Mar: R$200 payment, R$10 fee. Net 190,00 - 100,00 carried = 90,00 -> payout 27,00
 ('t_p4', 'aaaaaaaa-0000-0000-0000-000000000002', 'payment', 'pass_year', 20000, 'brl', '2026-03-10 12:00+00', 1000),
-- Apr: chargeback on that R$200. Net -200,00 -> payout 0, deficit 200,00
 ('t_d1', 'aaaaaaaa-0000-0000-0000-000000000002', 'dispute', null, -20000, 'brl', '2026-04-10 12:00+00', null),
-- May: R$100 payment, R$5 fee. 95,00 - 200,00 = -105,00 -> payout 0, deficit 105,00
 ('t_p5', 'aaaaaaaa-0000-0000-0000-000000000003', 'payment', 'pass_year', 10000, 'brl', '2026-05-10 12:00+00', 500),
-- Jun: dispute WON (+200,00 reversal) and a R$40 payment, R$2 fee. 238,00 - 105,00 = 133,00 -> payout 39,90
 ('t_d1r', 'aaaaaaaa-0000-0000-0000-000000000002', 'dispute_reversal', null, 20000, 'brl', '2026-06-10 12:00+00', null),
 ('t_p6', 'aaaaaaaa-0000-0000-0000-000000000003', 'payment', 'pass_year', 4000, 'brl', '2026-06-11 12:00+00', 200),
-- other creator: one payment whose fee is not known yet (fees_pending must be 1), then no deficit logic involved
 ('t_x1', 'aaaaaaaa-0000-0000-0000-000000000004', 'payment', 'pass_year', 10000, 'brl', '2026-01-15 12:00+00', null);

-- assertions (each raises if the math is wrong)
do $$
declare r record; got_p numeric; got_c numeric;
begin
  for r in select * from (values
    ('2026-01', 85.50, 0.00),  ('2026-02', 0.00, -100.00), ('2026-03', 27.00, 0.00),
    ('2026-04', 0.00, -200.00), ('2026-05', 0.00, -105.00), ('2026-06', 39.90, 0.00)
  ) as t(month, payout, carried_out) loop
    select payout, carried_out into got_p, got_c from public.creator_payouts where ref = 'zz_clawback' and month = r.month;
    if got_p is distinct from r.payout::numeric or round(got_c, 2) is distinct from r.carried_out::numeric then
      raise exception 'FAIL % : got payout % carried_out %, want % / %', r.month, got_p, got_c, r.payout, r.carried_out;
    end if;
  end loop;
  if exists (select 1 from public.creator_payouts where payout < 0) then raise exception 'FAIL negative payout'; end if;
  if (select fees_pending from public.creator_payouts where ref = 'zz_plain') <> 1 then raise exception 'FAIL fees_pending should be 1'; end if;
  if (select fees_pending from public.creator_payouts where ref = 'zz_clawback' and month = '2026-01') <> 0 then raise exception 'FAIL fees_pending should be 0'; end if;
  -- chargeback is not counted as gross, and shows in the disputes column
  if (select disputes from public.creator_payouts where ref = 'zz_clawback' and month = '2026-04') <> 200.00 then raise exception 'FAIL disputes column'; end if;
  if (select gross from public.creator_payouts where ref = 'zz_clawback' and month = '2026-04') <> 0 then raise exception 'FAIL gross counts a dispute'; end if;
  raise notice 'ALL CLAWBACK CHECKS PASSED';
end $$;

select month, ref, gross, refunds, disputes, fees, net, carried_in, payout, carried_out, fees_pending
from public.creator_payouts where ref like 'zz\_%' order by ref, month;

rollback;
