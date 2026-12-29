// US Spanish launch invariants: USD prices, MXN fallback, 988 copy, Lectura rename, Brazil untouched.
// Run: node --experimental-strip-types scripts/us-launch-test.mjs
import { readFileSync } from 'node:fs';
import { pricesFor, priceSetId } from '../supabase/functions/_shared/prices.ts';
import { visitorCountry, isUsVisitor, normalizeCountry } from '../supabase/functions/_shared/visitor.ts';
import { yearlyReminderDue, reminderEmail } from '../supabase/functions/_shared/renewalReminder.ts';

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

if (priceSetId('es-MX', 'US') !== 'es-US') fail('US visitors on Doña Lupe must use the USD set');
if (priceSetId('es-MX', 'MX') !== 'es-MX') fail('Mexico visitors must stay on MXN');
if (priceSetId('es-MX', null) !== 'es-MX') fail('missing country must fall back to MXN');
if (priceSetId('pt-BR', 'US') !== 'pt-BR') fail('Brazil must ignore US geo');

const usd = pricesFor('es-MX', 'US');
if (usd.currency !== 'usd') fail('US currency must be usd');
if (usd.amounts.monthly !== 499) fail('USD monthly must be $4.99');
if (usd.amounts.yearly !== 2999) fail('USD yearly must be $29.99');
if (usd.amounts.special !== 299) fail('USD single reading must be $2.99');
if (usd.amounts.yearly_offer !== 1999) fail('USD welcome offer must be $19.99');
if (usd.amounts.specials3 !== 599) fail('USD 3-pack must be $5.99');

const mxn = pricesFor('es-MX', 'MX');
if (mxn.currency !== 'mxn' || mxn.amounts.yearly !== 23900) fail('Mexico default yearly must stay $239 MXN until the new-user gate');
if (mxn.amounts.monthly !== 3900) fail('Mexico default monthly must stay $39 MXN until the new-user gate');
const brl = pricesFor('pt-BR', 'US');
if (brl.currency !== 'brl' || brl.amounts.yearly !== 5990) fail('Brazil prices must stay BRL');

if (normalizeCountry('us') !== 'US') fail('country codes must normalize');
if (normalizeCountry('XX') !== null) fail('unknown geo must be treated as missing');
if (!isUsVisitor('US') || isUsVisitor('MX')) fail('only US is the US visitor');

const headerReq = new Request('https://example.test', { headers: { 'cf-ipcountry': 'US' } });
if (visitorCountry(headerReq, 'MX') !== 'US') fail('edge geo header must win over the client country');
const bodyReq = new Request('https://example.test');
if (visitorCountry(bodyReq, 'US') !== 'US') fail('client country is used when the edge sent none');
if (visitorCountry(bodyReq, null) !== null) fail('missing geo must stay missing');

const now = Date.parse('2026-12-24T00:00:00Z');
const in30 = Math.floor((now + 30 * 86400000) / 1000);
const in10 = Math.floor((now + 10 * 86400000) / 1000);
if (!yearlyReminderDue({ interval: 'year', status: 'active', currentPeriodEnd: in30 }, now)) fail('yearly renewal in 30 days must be due');
if (yearlyReminderDue({ interval: 'year', status: 'active', currentPeriodEnd: in10 }, now)) fail('yearly renewal in 10 days is outside the 15-45 window');
if (yearlyReminderDue({ interval: 'month', status: 'active', currentPeriodEnd: in30 }, now)) fail('monthly plans do not get the yearly reminder');
if (yearlyReminderDue({ interval: 'year', status: 'active', currentPeriodEnd: in30, cancelAtPeriodEnd: true }, now)) fail('cancelled yearly plans must not get a reminder');
const mail = reminderEmail({ amountLabel: '$29.99 USD', intervalLabel: 'una vez al año', renewsOn: '23 de enero de 2027' });
if (!mail.text.includes('$29.99 USD') || !mail.text.includes('Administrar suscripción')) fail('reminder email must name the amount and cancel path');

const billing = readFileSync('supabase/functions/billing/index.ts', 'utf8');
if (!billing.includes("P.currency === 'usd'")) fail('USD checkout must be able to turn Adaptive Pricing off');
if (!billing.includes('DONA LUPE')) fail('USD charges must keep the DONA LUPE descriptor');
if (!billing.includes('custom_text')) fail('Doña Lupe checkout must send the entertainment disclaimer');
if (!billing.includes('price_set')) fail('checkout metadata must record the price set');
if (billing.includes("trial_period_days: plan === 'yearly' ? TRIAL_DAYS")) {
  // yearly trial stays
} else fail('yearly plan must keep the 3-day trial');

const web = readFileSync('src/lib/webBilling.ts', 'utf8');
if (!web.includes("currency === 'usd'")) fail('USD must format with a USD suffix');

const pt = readFileSync('src/markets/pt-BR/index.ts', 'utf8');
if (!pt.includes("title: 'Sua Previsão para 2027'")) fail('pt-BR 2027 title must stay unchanged');
if (pt.includes('Tu Lectura para 2027')) fail('pt-BR must not pick up the Spanish rename');

const terms = readFileSync('markets/es-MX/static/terminos.html', 'utf8');
if (!terms.includes('PROFECO') || !terms.includes('data-us-show')) fail('terms must keep Mexico copy and add US copy');
if (!terms.includes('geo-legal.js')) fail('terms must load the country script');
const usTerms = readFileSync('markets/es-MX/static/terminos-creadores-us.html', 'utf8');
if (!usTerms.includes('#ad') || !usTerms.includes('$15 USD')) fail('US creator terms must cover #ad and the USD rollover');
if (!usTerms.includes('PayPal, Wise o transferencia bancaria')) fail('US creator payout method must stay configurable');

const vercel = readFileSync('vercel.json', 'utf8');
const vercelJson = JSON.parse(vercel);
if (vercelJson.rewrites.some((rule) => String(rule.source).includes('api') || String(rule.destination).includes('/api'))) {
  fail('SPA rewrites must leave /api/geo alone');
}
if (!vercel.includes('terminos-creadores-us')) fail('US creator terms rewrite missing');

const reminder = readFileSync('supabase/functions/renewal-reminder/index.ts', 'utf8');
if (!reminder.includes("RENEWAL_REMINDER_DRY_RUN") || !reminder.includes("?? '1'")) fail('renewal reminder must default to dry-run');

console.log('us-launch ok');
