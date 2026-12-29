# Brazil new-user price test

Dona Cida only (`pt-BR`). Doña Lupe is unchanged. The production switch ships **off**. Do not turn it on until the owner says yes.

## What changes when the switch is on

New Brazil profiles created after the switch is on get `price_cohort = 'v2_2027'`. Everyone else stays `'v1'` and keeps today's prices.

| Product | v1 (today) | v2_2027 |
|---|---|---|
| Monthly / 1-month pass | R$ 9,90 | R$ 14,90 |
| Yearly / 1-year pass | R$ 59,90 | R$ 74,90 |
| Welcome yearly offer | R$ 39,90 | R$ 49,90 |
| 1 reading or 1 special reading | R$ 4,90 | R$ 9,90 |
| 3 readings or 3 special readings | R$ 9,90 | R$ 19,90 |
| 3 questions | R$ 4,90 | R$ 14,90 |

v2 paywall shows the monthly plan first. v1 keeps yearly first. The daily card stays free. Free and bonus questions stay the same.

Checkout uses inline Stripe `price_data`. The billing function picks the amount from the stored cohort. A price, amount, or cohort sent by the client is ignored.

## How to turn the switch on

In the Supabase SQL editor (service role), after the owner gives the go-ahead:

```sql
update public.push_config
  set value = 'on'
  where key = 'price_test_br_v2';

insert into public.push_config (key, value)
values ('price_test_br_v2_on_at', now()::text)
on conflict (key) do update set value = excluded.value;
```

New Brazil profiles created after that insert get `v2_2027`. Existing profiles stay `v1`.

## How to turn the switch off

```sql
update public.push_config
  set value = 'off'
  where key = 'price_test_br_v2';
```

People already stamped `v2_2027` keep the test prices. New profiles go back to `v1`. To stop the test for everyone, leave the switch off; do not rewrite existing cohorts unless the owner asks.

## Preview QA override (not for real users)

The production switch stays off. A separate flag assigns `v2_2027` only when **all** of these are true:

1. `price_test_br_v2_qa` is `on`
2. the request Origin/Referer is a `*.vercel.app` preview host
3. the profile is new (created at or after `price_test_br_v2_qa_on_at`)
4. the account has not already been shown a welcome offer, started checkout, or paid

```sql
-- start preview QA
insert into public.push_config (key, value) values
  ('price_test_br_v2_qa', 'on'),
  ('price_test_br_v2_qa_on_at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
on conflict (key) do update set value = excluded.value;

-- stop preview QA
update public.push_config set value = 'off' where key = 'price_test_br_v2_qa';
```

Turn the QA flag off when the preview run is done. Production hosts (`donacida.app`, `donalupe.app`) never take the QA path.

## Weekly report

`docs/price-test-weekly.sql` compares v1 vs v2 per week: paywall-view users, checkout starts, purchases, revenue, and revenue per paywall viewer. It excludes `report_exclusions`.
