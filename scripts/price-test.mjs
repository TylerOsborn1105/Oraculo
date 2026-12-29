// Brazil new-user price test: v1 stays the default, v2 amounts, Mexico untouched,
// server ignores a client price, paywall lead plan follows the cohort.
// Run: node --experimental-strip-types scripts/price-test.mjs
import { readFileSync } from 'node:fs';
import { pricesFor, PRICES_BR_V2 } from '../supabase/functions/_shared/prices.ts';
import { cohortOf, leadPlanFor, isPreviewOrigin } from '../supabase/functions/_shared/priceCohort.ts';

function read(path) {
  return readFileSync(path, 'utf8');
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const v1 = pricesFor('pt-BR', null);
if (v1.amounts.pass_month !== 990 || v1.amounts.pass_year !== 5990 || v1.amounts.pass_year_offer !== 3990) {
  fail('v1 Brazil pass prices must stay R$9,90 / R$59,90 / R$39,90');
}
if (v1.amounts.reading1 !== 490 || v1.amounts.readings3 !== 990 || v1.amounts.questions3 !== 490) {
  fail('v1 Brazil reading prices must stay R$4,90 / R$9,90 / R$4,90');
}
if (v1.amounts.special !== 490 || v1.amounts.specials3 !== 990) {
  fail('v1 Brazil special prices must stay R$4,90 / R$9,90');
}

const v2 = pricesFor('pt-BR', null, 'v2_2027');
if (v2.amounts.pass_month !== 1490 || v2.amounts.monthly !== 1490) fail('v2 monthly must be R$14,90');
if (v2.amounts.pass_year !== 7490 || v2.amounts.yearly !== 7490) fail('v2 yearly must be R$74,90');
if (v2.amounts.pass_year_offer !== 4990 || v2.amounts.yearly_offer !== 4990) fail('v2 welcome offer must be R$49,90');
if (v2.amounts.reading1 !== 990 || v2.amounts.special !== 990) fail('v2 single reading must be R$9,90');
if (v2.amounts.readings3 !== 1990 || v2.amounts.specials3 !== 1990) fail('v2 3-pack must be R$19,90');
if (v2.amounts.questions3 !== 1490) fail('v2 3 questions must be R$14,90');
if (PRICES_BR_V2.currency !== 'brl') fail('v2 stays in BRL');

const mx = pricesFor('es-MX', 'MX', 'v2_2027');
if (mx.amounts.yearly !== 23900 || mx.currency !== 'mxn') fail('Mexico must ignore the Brazil cohort');
const usd = pricesFor('es-MX', 'US', 'v2_2027');
if (usd.amounts.yearly !== 2999 || usd.currency !== 'usd') fail('US Spanish must ignore the Brazil cohort');

if (cohortOf('nope') !== 'v1' || cohortOf('v2_2027') !== 'v2_2027') fail('unknown cohort must fall back to v1');
if (leadPlanFor('pt-BR', 'v2_2027') !== 'monthly') fail('v2 Brazil must lead with monthly');
if (leadPlanFor('pt-BR', 'v1') !== 'yearly') fail('v1 Brazil must keep yearly first');
if (leadPlanFor('es-MX', 'v2_2027') !== 'yearly') fail('Mexico must keep yearly first');

if (!isPreviewOrigin(new Request('https://x', { headers: { origin: 'https://dona-cida-xxx.vercel.app' } }))) {
  fail('preview host must count as a Vercel preview');
}
if (isPreviewOrigin(new Request('https://x', { headers: { origin: 'https://donacida.app' } }))) {
  fail('production Brazil host must not count as a preview');
}
if (isPreviewOrigin(new Request('https://x', { headers: { origin: 'https://donalupe.app' } }))) {
  fail('production Mexico host must not count as a preview');
}

const billing = read('supabase/functions/billing/index.ts');
if (!billing.includes('resolvePriceCohort')) fail('billing must resolve the cohort on the server');
if (!billing.includes('pricesFor(market, country, cohort)')) fail('billing must price from the cohort');
if (!billing.includes('price_cohort: cohort')) fail('checkout metadata must record the cohort');
if (billing.includes('unit_amount: body') || billing.includes('cohortOf(body')) {
  fail('billing must not read a price or cohort from the client');
}

const paywall = read('src/app/paywall.tsx');
if (!paywall.includes("leadPlanOf(p) === 'monthly'")) fail('paywall must be able to lead with monthly');
if (!paywall.includes('price_cohort: cohortOf(p)')) fail('paywall_view must carry price_cohort');

const web = read('src/lib/webBilling.ts');
if (!web.includes('price_cohort: cohortOf(plans)')) fail('checkout_start and purchase must carry price_cohort');

const sql = read('docs/price-test-weekly.sql');
if (!sql.includes('report_exclusions') || !sql.includes('price_cohort')) fail('weekly SQL must split by cohort and exclude report_exclusions');

const mig = read('supabase/migrations/20261229130000_price_cohort.sql');
if (!mig.includes("'price_test_br_v2', 'off'")) fail('the production switch must ship off');

console.log('price-test: ok');
