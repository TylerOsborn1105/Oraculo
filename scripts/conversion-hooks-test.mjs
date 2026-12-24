// Brazil Pix+Card paywall, 2027 card, second free question, Day-2 / dormant hooks.
// Run: node --experimental-strip-types scripts/conversion-hooks-test.mjs
import { readFileSync } from 'node:fs';
import { brazilCheckoutPlan } from '../supabase/functions/_shared/brazilCheckout.ts';
import {
  freeLeftOf,
  freeQuestionLimit,
  isDay2OrLater,
  secondQuestionUnlocked,
} from '../supabase/functions/_shared/returnQuestion.ts';
import { comebackKind, daysAwayFrom } from '../src/lib/comeback.ts';
import { yearCardPath } from '../src/lib/yearCard.ts';
import { askTask, dailyTask, yearCardTask } from '../supabase/functions/_shared/readingTasks.ts';

function read(path) {
  return readFileSync(path, 'utf8');
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

if (brazilCheckoutPlan('yearly') !== 'pass_year') fail('Brazil yearly must remap to pass_year');
if (brazilCheckoutPlan('monthly') !== 'pass_month') fail('Brazil monthly must remap to pass_month');
if (brazilCheckoutPlan('yearly_offer') !== 'pass_year_offer') fail('Brazil welcome offer must remap to pass_year_offer');
if (brazilCheckoutPlan('reading1') !== 'reading1') fail('one-time readings must stay as they are');

if (isDay2OrLater('2026-12-22T15:00:00Z', '2026-12-22', 'America/Sao_Paulo')) {
  fail('the signup calendar day is still Day 1 in Sao Paulo');
}
if (!isDay2OrLater('2026-12-22T15:00:00Z', '2026-12-23', 'America/Sao_Paulo')) {
  fail('the next Sao Paulo calendar day is Day 2');
}
if (secondQuestionUnlocked({ createdAt: '2026-12-23T12:00:00Z', today: '2026-12-23', timeZone: 'America/Sao_Paulo' })) {
  fail('Day 1 without an install keeps the second question locked');
}
if (!secondQuestionUnlocked({
  createdAt: '2026-12-23T12:00:00Z',
  pwaInstalledAt: '2026-12-23T18:00:00Z',
  today: '2026-12-23',
  timeZone: 'America/Sao_Paulo',
})) fail('a home-screen install unlocks the second question on Day 1');
if (freeQuestionLimit(1, false) !== 1) fail('Day 1 free limit stays 1');
if (freeQuestionLimit(1, true) !== 2) fail('unlocked second question raises the free limit to 2');
if (freeLeftOf(1, 1, 2) !== 2) fail('invite/streak bonus must add on top of the second free question');
if (freeLeftOf(2, 0, 2) !== 0) fail('using both free questions leaves none');

if (comebackKind({ daysAway: 1, secondUnlocked: true, secondUsed: false, yearCardDrawn: false, freeLeft: 1 })) {
  fail('a next-day visit is not a 2+ day comeback');
}
if (comebackKind({ daysAway: 2, secondUnlocked: true, secondUsed: false, yearCardDrawn: false, freeLeft: 1 }) !== 'day2_question') {
  fail('Day 2 return with the second question open must lead with that unlock');
}
if (comebackKind({ daysAway: 4, secondUnlocked: true, secondUsed: true, yearCardDrawn: false, freeLeft: 0 }) !== 'year_card') {
  fail('3+ days dormant with an unclaimed 2027 card must use the year-card hook');
}
if (daysAwayFrom('2026-12-20', '2026-12-23') !== 3) fail('days away must count calendar days');

if (yearCardPath('pt-BR') !== '/carta-2027') fail('Brazil year card path');
if (yearCardPath('es-MX') !== '/carta-de-2027') fail('Mexico year card path');

if (!dailyTask().includes('could not be copied onto a stranger')) fail('daily prompt must demand a personal reading');
if (!askTask('O que há entre essa pessoa e eu?', '200-270', true).includes('first personal question')) {
  fail('the first free question prompt must be the high-leverage version');
}
if (!yearCardTask().includes('name once')) fail('the 2027 card prompt must use the profile');

const billing = read('supabase/functions/billing/index.ts');
if (!billing.includes("if (market === 'pt-BR') plan = brazilCheckoutPlan(plan)")) {
  fail('billing must remap Brazil subscription checkouts to Pix+Card passes');
}
if (!billing.includes("allowed_payment_method_types: isSub ? ['card'] : methodsFor(P.currency)")) {
  fail('one-time Brazil checkout must keep Pix then card');
}

const paywall = read('src/app/paywall.tsx');
if (!paywall.includes('brazilPass')) fail('Brazil paywall must use the one-time pass path');
if (!paywall.includes("startCheckout(pass, back)")) fail('Brazil primary plan button must open the pass checkout');
if (!paywall.includes("pass_year_offer")) fail('Brazil welcome offer must use the Pix+Card pass');
if (paywall.includes("brazilPass ? null") === false && !paywall.includes('{brazilPass ? null : (')) {
  fail('Brazil must hide the card-only subscription button');
}

const reading = read('supabase/functions/reading/index.ts');
if (!reading.includes("body.kind === 'yearcard'")) fail('reading function must accept the free 2027 card');
if (!reading.includes("special_id: 'carta2027'") && !reading.includes("specialId = 'carta2027'")) {
  fail('the 2027 card must persist as carta2027');
}
if (!reading.includes("body.kind === 'pwa_install'")) fail('reading function must record a home-screen install');
if (!reading.includes('p_free_limit: questionLimit')) fail('ask credits must use the Day-2 / install limit');
if (!reading.includes('QUALITY_MODEL')) fail('high-leverage readings must be able to use the quality model tier');
if (!reading.includes('thinking: { type: \'disabled\' }')) fail('streaming must keep thinking off');

const migration = read('supabase/migrations/20261223190000_conversion_hooks.sql');
if (!migration.includes('mark_pwa_install')) fail('install unlock must be a one-time RPC');
if (!migration.includes('readings_one_year_card')) fail('the 2027 card needs a unique index');
if (!migration.includes('if not exists')) fail('migration must stay idempotent');

const push = read('supabase/functions/push/index.ts');
if (!push.includes("kind: 'day2'")) fail('Day 2 push must tell people the second question opened');
if (!push.includes('winbackYear')) fail('dormant win-back must mention the unclaimed 2027 card');

const home = read('src/app/index.tsx');
if (!home.includes('YearCardBanner')) fail('home must feature the free 2027 card');
if (!home.includes('ComebackNote')) fail('home must show the welcome-back nudge');
if (!home.includes('SecondQuestionNote')) fail('home must surface the second free question');

const yearCard = read('src/app/carta-2027.tsx');
if (!yearCard.includes('drawing.current')) fail('2027 card draw must ignore a double tap');
if (!yearCard.includes('YearCardUpsell')) fail('the free 2027 card must show the Pix upsell');
if (!read('src/app/carta-de-2027.tsx').includes('carta-2027')) fail('Spanish year-card route must reuse the same screen');

const ask = read('src/app/ask.tsx');
if (!ask.includes('SecondQuestionNote')) fail('the ask limit must surface the second question');
if (!ask.includes('moment="reading"')) fail('the first reading must offer the Day-2 push prompt');

const onboarding = read('src/app/onboarding.tsx');
if (!onboarding.includes('moment="reading"')) fail('onboarding must offer the Day-2 push prompt after the first reading');

const pt = read('src/markets/pt-BR/index.ts');
const es = read('src/markets/es-MX/index.ts');
if (!pt.includes("title: 'Sua Carta de 2027'")) fail('pt-BR year card title missing');
if (!es.includes("title: 'Tu Carta de 2027'")) fail('es-MX year card title missing');
if (es.includes('mija') || es.includes('mijo')) fail('es-MX copy must not use mija/mijo');
if (!pt.includes('Pix ou cartão')) fail('Brazil copy must name Pix and card together');

const priceTable = read('supabase/functions/_shared/prices.ts');
const prices = priceTable.slice(priceTable.indexOf("'pt-BR':"), priceTable.indexOf("'es-MX':"));
if (!prices.includes('pass_year: 5990') || !prices.includes('pass_month: 990') || !prices.includes('pass_year_offer: 3990')) {
  fail('Brazil pass prices must stay R$59,90 / R$9,90 / R$39,90');
}
if (!prices.includes('reading1: 490') || !prices.includes('special: 490') || !prices.includes('specials3: 990')) {
  fail('Brazil reading prices must stay R$4,90 / R$9,90');
}

console.log('conversion-hooks-test: ok');
