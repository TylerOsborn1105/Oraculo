// The first daily card is part of onboarding, after the invite is claimed, and it must not
// be the paid question. Both locales share one badge name. Run: node scripts/first-draw-test.mjs
import { readFileSync } from 'node:fs';

function read(path) {
  return readFileSync(path, 'utf8');
}

const onboarding = read('src/app/onboarding.tsx');
const home = read('src/app/index.tsx');
const pt = read('src/markets/pt-BR/index.ts');
const es = read('src/markets/es-MX/index.ts');

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const steps = onboarding.match(/const STEPS = \[([^\]]+)\]/);
if (!steps) fail('STEPS not found');
const order = steps[1];
const readingAt = order.indexOf("'reading'");
const dailyAt = order.indexOf("'daily'");
const notifAt = order.indexOf("'notif'");
if (readingAt < 0 || dailyAt < 0 || readingAt > dailyAt) fail('daily step must come after the question reading');
if (notifAt >= 0 && notifAt < dailyAt) fail('the reminder prompt must not sit before the daily card');

const askFn = onboarding.slice(onboarding.indexOf('const drawFirstReading'), onboarding.indexOf('const drawDailyCard'));
if (!askFn.includes('claimInvite') || !askFn.includes("kind: 'ask'")) fail('the question reading must still claim the invite');
if (askFn.includes("kind: 'daily'")) fail('the question reading must not draw the daily card');

const dailyFn = onboarding.slice(onboarding.indexOf('const drawDailyCard'), onboarding.indexOf('const finishOnboarding'));
if (!dailyFn.includes("kind: 'daily'")) fail('onboarding must pull the daily card');
if (dailyFn.includes("kind: 'ask'") || dailyFn.includes('setFreeLeft')) fail('the daily card must not spend a question');
if (!dailyFn.includes('markFirstDraw')) fail('the daily pull must earn the badge');
if (!onboarding.includes('drawDailyCard(true)') || !onboarding.includes("step !== 'daily'")) fail('the daily card must start on its own after the reading');
if (!onboarding.includes('ReminderPrompt')) fail('the reminder prompt must sit on the daily card');
if (!onboarding.includes('s.afterReading')) fail('the reading must offer the daily card');

if (!home.includes('firstBadge') || !home.includes('hasFirstDrawBadge')) fail('home must show the earned badge');

if (!pt.includes("firstBadge: 'Primeira tiragem'")) fail('pt-BR badge copy missing');
if (!es.includes("firstBadge: 'Primera tirada'")) fail('es-MX badge copy missing');
if (!pt.includes('sem usar nenhuma pergunta') || !es.includes('sin usar ninguna pregunta')) {
  fail('both locales must say the daily card does not spend a question');
}

console.log('first-draw ok');
