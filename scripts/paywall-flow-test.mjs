// Onboarding must not open the paywall while a free or bonus question is left.
// The Brazil paywall leads with the one-time Pix reading, scrolls as one view,
// and does not call prices unavailable while they are still loading.
// Run: node --experimental-strip-types scripts/paywall-flow-test.mjs
import { readFileSync } from 'node:fs';
import { shouldShowPaywallAfterOnboarding } from '../src/lib/onboardingGate.ts';

function read(path) {
  return readFileSync(path, 'utf8');
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

if (shouldShowPaywallAfterOnboarding(true, 0) !== false) fail('a crisis reply must not open the paywall');
if (shouldShowPaywallAfterOnboarding(true, 1) !== false) fail('a crisis reply must not open the paywall even with a question left');
if (shouldShowPaywallAfterOnboarding(false, 1) !== false) fail('a leftover bonus question must land on home, not the paywall');
if (shouldShowPaywallAfterOnboarding(false, 2) !== false) fail('any leftover free question must land on home');
if (shouldShowPaywallAfterOnboarding(false, 0) !== true) fail('the paywall still opens once the free questions are spent');

const onboarding = read('src/app/onboarding.tsx');
if (!onboarding.includes('shouldShowPaywallAfterOnboarding')) fail('onboarding must use the paywall gate');
if (!onboarding.includes('refreshRitual')) fail('onboarding must refresh the remaining questions before choosing the paywall');
if (!onboarding.includes("from: 'onboarding'") && !onboarding.includes("router.replace('/goal')")) {
  fail('after onboarding, Brazil opens the goal flow and Mexico still reaches the paywall when questions are spent');
}
if (!onboarding.includes('shouldStartGoalFlowAfterOnboarding')) fail('onboarding must use the goal-flow gate');

const home = read('src/app/index.tsx');
if (!home.includes('bonusKicker') || !home.includes('bonusCta')) fail('home must show the bonus-question card');
if (!home.includes('questionsLeft > 0')) fail('the bonus card must wait until a question is actually left');

const paywall = read('src/app/paywall.tsx');
if (paywall.includes('topPix') || paywall.includes('bottomScroll') || paywall.includes('bottomPix')) {
  fail('the paywall must scroll as one view, not a fixed header over a second scroll');
}
if (!paywall.includes("pricing === 'loading'") || !paywall.includes('s.loading')) fail('paywall must show a loading state while prices fetch');
if (!paywall.includes('closeHit') || !paywall.includes('width: 44') || !paywall.includes('height: 44')) fail('close control must be at least 44x44');
if (!paywall.includes('softCloseHit') || !paywall.includes('minHeight: 44')) fail('skip control must be at least 44px tall');
if (!paywall.includes('leadWithOneTime') || !paywall.includes('showOneTime')) fail('Brazil one-time readings must be able to lead the paywall');
if (!paywall.includes('brazilPass')) fail('Brazil web paywall must send primary buttons to the Pix+Card pass');
if (!paywall.includes("target.id === 'yearly' ? 'pass_year' : 'pass_month'")) fail('Brazil yearly/monthly buttons must open pass_year / pass_month');

const pt = read('src/markets/pt-BR/index.ts');
if (!pt.includes("title: 'Pix ou cartão'") || !pt.includes("mark: 'Pix'")) fail('pt-BR one-time offer must highlight Pix');
if (!pt.includes('bonusKicker') || !pt.includes('loading:')) fail('pt-BR bonus and loading copy missing');

const es = read('src/markets/es-MX/index.ts');
const esPay = es.slice(es.indexOf('    paywall:'), es.indexOf('    settings:'));
if (/^\s*(payPix|pixNote|title|hint|ctaCard):[^\n]*Pix/m.test(esPay) || esPay.includes('oneTime:')) {
  fail('es-MX paywall copy must not offer Pix');
}
if (!es.includes('bonusKicker') || !es.includes('loading:')) fail('es-MX bonus and loading copy missing');
if (!es.includes('Está lista para usarla')) fail('es-MX bonus copy must stay in Mexican Spanish');
if (!es.includes('checkoutNote:')) fail('es-MX paywall must carry the AI entertainment disclaimer');
if (!paywall.includes('s.checkoutNote')) fail('paywall must show the disclaimer under the CTA');
if (!paywall.includes("leadPlanOf(p) === 'monthly'")) fail('paywall must be able to lead with monthly');
if (!paywall.includes('setSelected(leadPlanOf(p))')) fail('paywall must select the lead plan by default');
if (!paywall.includes('paying.current')) fail('paywall checkout must ignore a double tap');
if (!es.includes("yearlyBadge: 'menos de $22 MXN al mes'")) fail('es-MX yearly badge must match the new $259 yearly price');

for (const file of ['public/index.html', 'markets/es-MX/static/index.html']) {
  const html = read(file);
  if (!html.includes('viewport-fit=cover')) fail(`${file} is missing viewport-fit=cover`);
}

console.log('paywall-flow ok');
