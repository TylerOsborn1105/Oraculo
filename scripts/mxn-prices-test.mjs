// Mexico new-user MXN prices, grandfathering, USD/BRL unchanged.
// Run: node --experimental-strip-types scripts/mxn-prices-test.mjs
import { readFileSync } from 'node:fs';
import {
  MXN_LEGACY_AMOUNTS,
  MXN_NEW_AMOUNTS,
  MXN_NEW_LOOKUP_KEYS,
  mxnPriceGeneration,
  mxnPriceSet,
  pricesFor,
  priceSetId,
  resolveMxnCutoffIso,
} from '../supabase/functions/_shared/prices.ts';

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

if (priceSetId('es-MX', 'MX') !== 'es-MX') fail('Mexico stays on the MXN set');
if (priceSetId('es-MX', 'US') !== 'es-US') fail('US visitors stay on USD');
if (priceSetId('pt-BR', 'MX') !== 'pt-BR') fail('Brazil ignores Mexico geo');

const usd = pricesFor('es-MX', 'US');
if (usd.amounts.monthly !== 499 || usd.amounts.yearly !== 2999 || usd.amounts.yearly_offer !== 1999) {
  fail('USD prices must stay $4.99 / $29.99 / $19.99');
}
if (usd.amounts.special !== 299 || usd.amounts.specials3 !== 599 || usd.amounts.questions3 !== 299) {
  fail('USD one-time prices must stay $2.99 / $5.99');
}

const brl = pricesFor('pt-BR', 'US');
if (brl.currency !== 'brl' || brl.amounts.monthly !== 990 || brl.amounts.yearly !== 5990) {
  fail('Brazil prices must stay BRL');
}
const brlV2 = pricesFor('pt-BR', 'US', 'v2_2027');
if (brlV2.amounts.yearly !== 7490) fail('Brazil v2 cohort prices must stay available');
const mxDefault = pricesFor('es-MX', 'MX', 'v2_2027');
if (mxDefault.amounts.yearly !== 23900) fail('Mexico must ignore the Brazil cohort and keep the legacy catalog in pricesFor');

const neu = mxnPriceSet('new');
if (neu.amounts.monthly !== 5900) fail('new monthly must be $59');
if (neu.amounts.yearly !== 25900) fail('new yearly must be $259');
if (neu.amounts.yearly_offer !== 19900) fail('new welcome yearly must be $199');
if (neu.amounts.special !== 2900 || neu.amounts.questions3 !== 2900 || neu.amounts.reading1 !== 2900) {
  fail('new single reading / 3 questions must be $29');
}
if (neu.amounts.specials3 !== 4900 || neu.amounts.readings3 !== 4900) fail('new 3-pack must be $49');

const old = mxnPriceSet('legacy');
if (old.amounts.monthly !== 3900 || old.amounts.yearly !== 23900 || old.amounts.yearly_offer !== 15900) {
  fail('legacy subscriptions must stay $39 / $239 / $159');
}
if (old.amounts.special !== 1900 || old.amounts.specials3 !== 3900) fail('legacy one-time prices must stay $19 / $39');

if (MXN_NEW_AMOUNTS.monthly !== 5900 || MXN_LEGACY_AMOUNTS.yearly !== 23900) fail('amount tables drifted');
if (MXN_NEW_LOOKUP_KEYS.monthly !== 'dona_lupe_mxn_monthly_2026') fail('monthly lookup_key drifted');
if (MXN_NEW_LOOKUP_KEYS.yearly_offer !== 'dona_lupe_mxn_yearly_offer_2026') fail('offer lookup_key drifted');

if (mxnPriceGeneration({ createdAt: '2026-12-01T00:00:00Z', cutoffIso: null }) !== 'legacy') {
  fail('missing cutoff must keep legacy prices');
}
if (mxnPriceGeneration({ createdAt: '2026-12-30T00:00:00Z', cutoffIso: 'off' }) !== 'legacy') {
  fail('cutoff off must keep legacy prices');
}
if (mxnPriceGeneration({ createdAt: '2026-12-30T00:00:00Z', cutoffIso: '' }) !== 'legacy') {
  fail('empty cutoff must keep legacy prices');
}

const iso = '2026-12-29T15:00:00.000Z';
if (resolveMxnCutoffIso({ configPresent: true, configValue: iso, envValue: '2026-01-01T00:00:00.000Z' }) !== iso) {
  fail('a push_config timestamp must win over the env fallback');
}
if (resolveMxnCutoffIso({ configPresent: true, configValue: 'off', envValue: iso }) !== null) {
  fail('push_config off must turn the gate off even if the env fallback is set');
}
if (resolveMxnCutoffIso({ configPresent: true, configValue: '', envValue: iso }) !== null) {
  fail('an empty push_config value must turn the gate off');
}
if (resolveMxnCutoffIso({ configPresent: false, envValue: iso }) !== iso) {
  fail('a missing push_config row must fall back to the env timestamp');
}
if (resolveMxnCutoffIso({ configPresent: false, envValue: 'off' }) !== null) {
  fail('env off must keep the gate off');
}
if (resolveMxnCutoffIso({ configPresent: false, envValue: null }) !== null) {
  fail('missing config and missing env must keep the gate off');
}
if (resolveMxnCutoffIso({ configPresent: true, configValue: 'not-a-date', envValue: iso }) !== null) {
  fail('an unreadable push_config value must keep the gate off');
}
if (mxnPriceGeneration({
  createdAt: '2026-12-30T00:00:00Z',
  cutoffIso: resolveMxnCutoffIso({ configPresent: true, configValue: iso }),
}) !== 'new') {
  fail('a new account after the config cutoff must get the new prices');
}
if (mxnPriceGeneration({
  createdAt: '2026-12-01T00:00:00Z',
  cutoffIso: resolveMxnCutoffIso({ configPresent: true, configValue: iso }),
}) !== 'legacy') {
  fail('an older account must stay on legacy prices after the config cutoff');
}
if (mxnPriceGeneration({ createdAt: '2026-12-01T00:00:00Z', cutoffIso: '2026-12-29T00:00:00Z' }) !== 'legacy') {
  fail('accounts created before the cutoff must keep legacy prices');
}
if (mxnPriceGeneration({ createdAt: '2026-12-30T00:00:00Z', cutoffIso: '2026-12-29T00:00:00Z' }) !== 'new') {
  fail('accounts created after the cutoff get the new prices');
}
if (mxnPriceGeneration({ createdAt: null, cutoffIso: '2026-12-29T00:00:00Z' }) !== 'legacy') {
  fail('missing created_at must keep the promised legacy price');
}
if (mxnPriceGeneration({
  createdAt: '2026-12-30T00:00:00Z',
  offerShownAt: '2026-12-20T00:00:00Z',
  cutoffIso: '2026-12-29T00:00:00Z',
}) !== 'legacy') {
  fail('a welcome offer shown before the cutoff must keep the old offer price');
}

const billing = readFileSync('supabase/functions/billing/index.ts', 'utf8');
if (!billing.includes('mxn_new_user_prices_after') && !billing.includes('MXN_CUTOFF_KEY')) {
  fail('billing must read the new-user cutoff from push_config');
}
if (!billing.includes("from('push_config')")) fail('billing must load the Mexico cutoff the same way as the Brazil switch');
if (!billing.includes('MXN_NEW_USER_PRICES_AFTER')) fail('billing must keep the env var as a fallback');
if (!billing.includes('mxnPriceGeneration')) fail('billing must grandfather by account age');
if (!billing.includes('catalogPriceId')) fail('billing must be able to read catalog Prices by lookup_key');
if (!billing.includes("price_data:")) fail('checkout must still fall back to inline price_data');
if (!billing.includes("brazilCheckoutPlan")) fail('Brazil checkout mapping must stay');

const paywall = readFileSync('src/app/paywall.tsx', 'utf8');
if (!paywall.includes("leadPlanOf(p) === 'monthly'")) fail('peso paywall must lead with monthly');
const web = readFileSync('src/lib/webBilling.ts', 'utf8');
if (!web.includes("plans?.currency === 'mxn') return 'monthly'")) fail('Mexico pesos must lead with monthly without changing Brazil leadPlan');
if (!billing.includes('priceCohort: cohort') || !billing.includes('leadPlan')) fail('plans response must keep Brazil priceCohort and leadPlan');
if (!billing.includes("P.currency === 'mxn' ? 'monthly' : leadPlanFor(market, cohort)")) {
  fail('Mexico monthly lead must not rewrite Brazil leadPlanFor');
}

const terms = readFileSync('markets/es-MX/static/terminos.html', 'utf8');
if (!terms.includes('Si ya tienes una suscripción, se queda el precio con el que la contrataste')) {
  fail('Mexico terms must say existing subscribers keep their price');
}
if (!terms.includes('PROFECO')) fail('Mexico terms must keep PROFECO');

const pt = readFileSync('src/markets/pt-BR/index.ts', 'utf8');
if (pt.includes('menos de $22 MXN')) fail('pt-BR must not pick up the Mexico badge');
if (!pt.includes('menos de R$5 por mês')) fail('pt-BR yearly badge must stay');

console.log('mxn-prices ok');
