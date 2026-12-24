// QA and traffic-spike invariants for the shared backend and the Mexico overlay.
// Run: node scripts/qa-fixes-test.mjs
import { readFileSync } from 'node:fs';

function read(path) {
  return readFileSync(path, 'utf8');
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const reading = read('supabase/functions/reading/index.ts');
const billing = read('supabase/functions/billing/index.ts');
const ask = read('src/app/ask.tsx');
const year = read('src/app/previsao-2027.tsx');
const es = read('src/markets/es-MX/index.ts');
const pt = read('src/markets/pt-BR/index.ts');
const helper = read('supabase/functions/_shared/ipRateLimit.ts');
const conc = read('supabase/migrations/20261221080000_reading_concurrency.sql');
const reports = read('supabase/migrations/20261221081000_report_market_split.sql');
const mxHome = read('markets/es-MX/static/index.html');
const privacy = read('markets/es-MX/static/privacidad.html');
const terms = read('markets/es-MX/static/terminos.html');
const creatorTerms = read('markets/es-MX/static/terminos-creadores.html');
const push = read('supabase/functions/_shared/push.ts');

if (!reading.includes('consume_ask_credit')) fail('ask credits must be consumed atomically');
if (!reading.includes('consume_gift_special')) fail('gift specials must be consumed atomically');
if (!reading.includes('claim_daily_draw')) fail('daily streak gifts must be claimed once');
if (!reading.includes('claim_invite_bonus')) fail('invite bonus must be claimed once');
if (!ask.includes('inflight')) fail('ask submit must ignore a double tap');
if (!year.includes('drawing.current')) fail('2027 draw must ignore a double tap');
if (!read('src/app/carta-2027.tsx').includes('drawing.current')) fail('2027 card draw must ignore a double tap');

if (!helper.includes("?? '60'")) fail('IP burst default must be loosened for CGNAT');
if (!helper.includes("?? '400'")) fail('IP hourly default must be loosened for CGNAT');
if (!helper.includes("?? '2000'")) fail('IP daily default must be loosened for CGNAT');
if (!conc.includes('random() < 0.02')) fail('IP cleanup must be probabilistic');
if (!conc.includes('refund_reading_ip_rate')) fail('failed AI calls must be able to refund IP quota');
if (!conc.includes('readings_one_year_forecast')) fail('2027 readings need a unique index');

if (!billing.includes("Deno.env.get('STRIPE_PORTAL_CONFIG_MX') || 'bpc_1UozNnCNMzZaNdJnlZF1MGD8'")) {
  fail('es-MX portal must pass the Mexico configuration id');
}
if (!billing.includes("portalParams.return_url = 'https://donalupe.app/'")) {
  fail('es-MX portal must return to donalupe.app');
}
if (!billing.includes('return_url: `${origin}${path}`')) fail('pt-BR portal return_url must stay origin + path');
const portalBlock = billing.slice(billing.indexOf("if (body.action === 'portal')"), billing.indexOf("if (body.action === 'checkout')"));
if (!portalBlock.includes("if (market === 'es-MX')")) fail('Mexico portal config must be gated on es-MX');
if (portalBlock.indexOf('portalParams.configuration') < portalBlock.indexOf("if (market === 'es-MX')")) {
  fail('pt-BR portal sessions must not send a configuration id');
}

if (es.includes('mija') || es.includes('mijo')) fail('es-MX UI copy must not use mija/mijo');
if (!es.includes('corazón')) fail('es-MX UI should keep gender-neutral corazón');
if (!pt.includes('meu bem')) fail('pt-BR copy must stay unchanged');
if (!reading.includes('mij[oa]')) fail('neutral rewrite must catch mija/mijo');

if ((mxHome.match(/<meta name="description"/g) ?? []).length !== 0) {
  fail('es-MX home overlay must not duplicate the description Expo injects');
}
if (!privacy.includes('rel="canonical" href="https://donalupe.app/privacidad.html"')) fail('privacidad canonical missing');
if (!terms.includes('rel="canonical" href="https://donalupe.app/terminos.html"')) fail('terminos canonical missing');
if (!creatorTerms.includes('rel="canonical" href="https://donalupe.app/terminos-creadores.html"')) {
  fail('terminos-creadores canonical missing');
}

if (!push.includes("url: '/lectura-2027'")) fail('es-MX 2027 push must open the Spanish path');
if (!push.includes('tu Lectura para 2027')) fail('es-MX 2027 push must say Lectura');
if (!push.includes("url: '/previsao-2027'")) fail('pt-BR 2027 push must keep /previsao-2027');

if (!reports.includes('creator_stats_market')) fail('creator stats must expose market and currency');
if (!reports.includes("lower(stripe_ledger.currency) = 'brl'")) fail('creator_stats BRL columns must stay Brazil-only');
if (!reports.includes('funnel_market')) fail('funnel must expose market');
if (!reports.includes('gross_brl')) fail('creator_stats must keep the Brazil column names');

const webBilling = read('src/lib/webBilling.ts');
if (!webBilling.includes('statusInflight')) fail('billing status calls must share one in-flight request');
if (!webBilling.includes('STATUS_TTL_MS')) fail('billing status needs a short TTL cache');
if (!webBilling.includes('invalidateWebStatus')) fail('purchase, confirm, and portal must invalidate the status cache');

const grant = read('supabase/functions/_shared/grant.ts');
if (!grant.includes("rpc('add_question_credits'")) fail('question credits must use an atomic increment');
if (!grant.includes("rpc('add_gift_specials'")) fail('specials3 credits must use an atomic increment');
if (grant.includes('bonus_questions ?? 0) + n') || grant.includes('gift_specials ?? 0) + SPECIAL_BUNDLE')) {
  fail('grant.ts must not read-then-write credit counters');
}

const rls = read('supabase/migrations/20261221090000_credits_and_rls.sql');
for (const table of ['profiles', 'readings', 'web_entitlements', 'web_purchases', 'events']) {
  if (!rls.includes(table)) fail(`RLS migration must cover ${table}`);
}
if (!rls.includes('(select auth.uid())')) fail('RLS policies must wrap auth.uid() in a select');

const pushFn = read('supabase/functions/push/index.ts');
if (!pushFn.includes('Promise.allSettled')) fail('push sends must run with bounded concurrency');
if (!pushFn.includes('PUSH_CONCURRENCY = 20')) fail('push concurrency must be capped at 20');

if (!billing.includes('function allowedOrigin')) fail('billing must allowlist redirect origins');
if (!billing.includes('donacida.app') || !billing.includes('donalupe.app') || !billing.includes('.vercel.app') || !billing.includes('localhost')) {
  fail('origin allowlist must include both markets, Vercel previews, and localhost');
}
if (billing.includes('/^https?:\\/\\//')) fail('billing must not accept any http(s) origin');

const special = read('src/app/special/[id].tsx');
if (!special.includes('Redirect href="/"')) fail('an unknown special id must redirect home');
if (special.includes('if (!sp) return null')) fail('an unknown special id must not hang on a blank screen');

console.log('qa-fixes-test: ok');
