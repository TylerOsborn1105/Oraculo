// Client 429 handling and localized rate-limit copy for both markets.
// Run: node scripts/ip-rate-limit-test.mjs
import { readFileSync } from 'node:fs';

function read(path) {
  return readFileSync(path, 'utf8');
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const api = read('src/lib/api.ts');
const reading = read('supabase/functions/reading/index.ts');
const helper = read('supabase/functions/_shared/ipRateLimit.ts');
const markets = read('supabase/functions/_shared/markets.ts');
const pt = read('src/markets/pt-BR/index.ts');
const es = read('src/markets/es-MX/index.ts');
const types = read('src/markets/types.ts');
const ask = read('src/app/ask.tsx');
const home = read('src/app/index.tsx');
const onboarding = read('src/app/onboarding.tsx');
const special = read('src/app/special/[id].tsx');

if (!api.includes("'rate'")) fail('ApiErrorCode must include rate');
if (!api.includes("code === 'rate'")) fail('readingErrorText must show the localized rate-limit sentence');
if (!api.includes('asApiError')) fail('requestReading must map 429 payloads without throwing unknown codes');
if (!api.includes('status === 429')) fail('a 429 with no JSON body must still become a rate error');

if (!pt.includes("rate: 'Muitas leituras seguidas por aqui, meu bem. Espera um pouquinho e tenta de novo.'")) {
  fail('pt-BR rate-limit copy missing');
}
if (!es.includes("rate: 'Van muchas lecturas seguidas por aquí, corazón. Espera un ratito e inténtalo de nuevo.'")) {
  fail('es-MX rate-limit copy missing');
}
if (!types.includes('rate: string')) fail('Market errors type must include rate');

if (!markets.includes("rateLimit: 'Muitas leituras seguidas por aqui, meu bem. Espera um pouquinho e tenta de novo.'")) {
  fail('server pt-BR rateLimit copy missing');
}
if (!markets.includes("rateLimit: 'Van muchas lecturas seguidas por aquí, corazón. Espera un ratito e inténtalo de nuevo.'")) {
  fail('server es-MX rateLimit copy missing');
}

if (!reading.includes('checkReadingIpRate')) fail('reading function must call the IP rate limiter');
if (!reading.includes('refundReadingIpRate')) fail('a failed AI call must refund the IP hit');
if (!reading.includes('AbortSignal.timeout')) fail('Anthropic fetch must time out');
if (!reading.includes("error: 'rate'") && !reading.includes('RATE_LIMIT_ERROR')) fail('reading function must return error rate');
if (!reading.includes('m.rateLimit')) fail('429 body must use the market rateLimit sentence');
if (!reading.includes('paidUserBypassesIpRateLimit')) fail('paid users must skip the IP cap');
if (!reading.includes("body.kind === 'daily'")) fail('daily cards must still be considered');
const crisisAt = reading.indexOf('CRISIS_RE.test');
const rateAt = reading.indexOf('enforceFreeIpRate(req');
if (crisisAt < 0 || rateAt < 0 || crisisAt > rateAt) {
  fail('crisis replies must stay ahead of the IP cap');
}

if (!helper.includes('console.warn')) fail('fail-open path must log a warning');
if (!helper.includes('SHA-256')) fail('IPs must be hashed with SHA-256');

if (!ask.includes('readingErrorText')) fail('ask screen must keep using readingErrorText');
if (!home.includes('readingErrorText')) fail('home daily card must keep using readingErrorText');
if (!onboarding.includes('readingErrorText')) fail('onboarding question must keep using readingErrorText');
if (!onboarding.includes("e.code === 'rate'")) fail('onboarding daily card must show the rate-limit sentence on 429');
if (!special.includes('readingErrorText')) fail('special readings must keep using readingErrorText');
if (ask.includes("code === 'limit'") && ask.includes("code === 'rate'")) {
  fail('ask must not treat a rate-limit 429 as a free-question paywall');
}

console.log('ip-rate-limit-test: ok');
