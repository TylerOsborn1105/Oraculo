// Goal-and-commitment flow: Brazil on, Mexico off, crisis and paying users never see it,
// skip keeps free questions, and the personalized paywall keeps the existing prices.
// Run: node --experimental-strip-types scripts/goal-flow-test.mjs
import { readFileSync } from 'node:fs';
import { shouldShowPaywallAfterOnboarding, shouldStartGoalFlowAfterOnboarding } from '../src/lib/onboardingGate.ts';

function read(path) {
  return readFileSync(path, 'utf8');
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

if (shouldStartGoalFlowAfterOnboarding({ enabled: true, crisis: false, premium: false }) !== true) {
  fail('Brazil must start the goal flow after onboarding');
}
if (shouldStartGoalFlowAfterOnboarding({ enabled: true, crisis: true, premium: false }) !== false) {
  fail('a crisis reply must skip the goal flow');
}
if (shouldStartGoalFlowAfterOnboarding({ enabled: true, crisis: false, premium: true }) !== false) {
  fail('a paying user must never see the goal flow');
}
if (shouldStartGoalFlowAfterOnboarding({ enabled: false, crisis: false, premium: false }) !== false) {
  fail('Mexico must keep the goal flow off');
}
if (shouldShowPaywallAfterOnboarding(true, 0) !== false) fail('crisis still bypasses the paywall');
if (shouldShowPaywallAfterOnboarding(false, 1) !== false) fail('Mexico still sends a leftover bonus question home');

const pt = read('src/markets/pt-BR/index.ts');
const es = read('src/markets/es-MX/index.ts');
if (!pt.includes('goalFlowEnabled: true')) fail('pt-BR goal flow must be on');
if (!es.includes('goalFlowEnabled: false')) fail('es-MX goal flow must stay off');
if (!pt.includes("skip: 'Pular e continuar de graça'")) fail('pt-BR skip copy missing');
if (!pt.includes("love: 'continue refletindo sobre a sua vida amorosa'")) fail('love paywall title missing');
if (!pt.includes("'Perguntas à vontade (uso justo)'")) fail('personalized bullets must lead with fair-use questions');
if (!pt.includes('A Leitura do Amor e as outras 3 leituras especiais incluídas')) fail('love topic must name A Leitura do Amor');
if (!pt.includes('Abre-Caminhos e as outras leituras especiais incluídas')) fail('work topic must name Abre-Caminhos');
if (!pt.includes('Sua pergunta grátis de convite continua guardada.')) fail('invited bonus line missing');
if (!pt.includes("paywallClose: 'Agora não. Quero seguir de graça.'")) fail('personalized close copy missing');
if (!pt.includes("cigano: 'Baralho Cigano'")) fail('pt-BR deck name must stay Baralho Cigano');
if (!pt.includes('Topa 30 dias com a Dona Cida?')) fail('pt-BR commitment title missing');
if (!pt.includes('Topa contar comigo nos próximos 30 dias?')) fail('doubt commitment title missing');
if (pt.includes('—') && /goalFlow:[\s\S]*?—/.test(pt.slice(pt.indexOf('goalFlow:'), pt.indexOf('home:')))) {
  fail('pt-BR goal-flow copy must not use em dashes');
}
if (!es.includes('¿Te animas a 30 días con Doña Lupe?')) fail('es-MX commitment copy missing');
if (!es.includes('Baraja Gitana')) fail('es-MX must keep Baraja Gitana');

const onboarding = read('src/app/onboarding.tsx');
if (!onboarding.includes('shouldStartGoalFlowAfterOnboarding')) fail('onboarding must start the goal flow when the market flag is on');
if (!onboarding.includes("router.replace('/goal')")) fail('onboarding must open the goal screen');
if (!onboarding.includes("track('onboarding_complete'")) fail('onboarding must record onboarding_complete');
if (!onboarding.includes('refreshPremium')) fail('onboarding must check paying status before the goal flow');

const goal = read('src/app/goal.tsx');
if (!goal.includes('goal_flow_view') || !goal.includes('goal_answer') || !goal.includes('goal_commitment') || !goal.includes('goal_flow_skip')) {
  fail('goal screen must record the flow events');
}
if (!goal.includes('s.skip')) fail('every goal screen must offer the free skip');
if (!goal.includes("from: 'goal'")) fail('accepting the commitment must open the personalized paywall');
if (!goal.includes("import('./paywall')") || !goal.includes("import('./index')")) {
  fail('the goal screen must prefetch home and paywall so skip still works offline');
}

const paywall = read('src/app/paywall.tsx');
if (!paywall.includes("from === 'goal'")) fail('paywall must personalize when coming from the goal flow');
if (!paywall.includes('refreshRitual') || !paywall.includes('invitedBonus: isInvitedUser() && left > 0')) {
  fail('the personalized paywall must refresh remaining questions before the invite bonus line');
}
if (!onboarding.includes('await refreshRitual()')) fail('onboarding must refresh the invite bonus before the goal flow');
if (!paywall.includes('paywall_dismiss')) fail('closing the paywall must record paywall_dismiss');
if (!paywall.includes('brazilPass')) fail('Brazil Pix/card pass must stay');

const track = read('src/lib/track.ts');
if (!track.includes('flow_version') || !track.includes('invited')) fail('funnel events must carry flow_version and invited');
if (!track.includes("'checkout_start'") || !track.includes("'purchase'") || !track.includes("'paywall_view'")) {
  fail('existing paywall and checkout events must get the new props');
}

const prices = read('supabase/functions/_shared/prices.ts');
const br = prices.slice(prices.indexOf("'pt-BR':"), prices.indexOf("'es-MX':"));
if (!br.includes('pass_year: 5990') || !br.includes('pass_month: 990') || !br.includes('reading1: 490')) {
  fail('Brazil prices must stay unchanged');
}

const sql = read('docs/goal-flow-weekly.sql');
if (!sql.includes('report_exclusions') || !sql.includes('stripe_ledger') || !sql.includes('next_day_return')) {
  fail('weekly SQL must exclude report_exclusions, confirm buyers on stripe_ledger, and count next-day return');
}

console.log('goal-flow ok');
