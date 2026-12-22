// Prompt caching, SSE + JSON fallback, refusal, daily-path speedup, and BR/MX prompt parity.
// Run: node --experimental-strip-types scripts/speed-stream-quality-test.mjs
import { readFileSync } from 'node:fs';
import { genderUnknown, systemBlocks } from '../supabase/functions/_shared/prompt.ts';
import { MARKETS, RULES } from '../supabase/functions/_shared/markets.ts';

function read(path) {
  return readFileSync(path, 'utf8');
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const reading = read('supabase/functions/reading/index.ts');
const api = read('src/lib/api.ts');
const markets = read('supabase/functions/_shared/markets.ts');
const prompt = read('supabase/functions/_shared/prompt.ts');
const pt = read('src/markets/pt-BR/index.ts');
const es = read('src/markets/es-MX/index.ts');
const onboarding = read('src/app/onboarding.tsx');
const home = read('src/app/index.tsx');
const view = read('src/components/ReadingView.tsx');

// --- Prompt caching structure ---
if (!prompt.includes("cache_control: { type: 'ephemeral' }")) fail('stable system prefix must be marked ephemeral');
if (!reading.includes('systemBlocks(m, RULES, who)')) fail('askClaude must send structured system blocks');
if (!reading.includes('cache_write_tokens') || !reading.includes('cache_read_tokens')) {
  fail('logAiCall must still record cache write/read tokens');
}

const unknownWho = 'About the person:\nGrammatical gender: UNKNOWN.';
const knownWho = 'About the person:\nGrammatical gender: the person asked to be spoken to in the FEMININE.';
if (!genderUnknown(unknownWho) || genderUnknown(knownWho)) fail('genderUnknown must key off the UNKNOWN note');

const mxUnknown = systemBlocks(MARKETS['es-MX'], RULES, unknownWho);
const mxKnown = systemBlocks(MARKETS['es-MX'], RULES, knownWho);
const brUnknown = systemBlocks(MARKETS['pt-BR'], RULES, unknownWho);
if (mxUnknown.length !== 2) fail('Mexico unknown-gender calls must add the long gender guide as a second block');
if (mxKnown.length !== 1) fail('Mexico known-gender calls must keep only the cached system prefix');
if (brUnknown.length !== 1) fail('Brazil has no separate gender guide block');
if (!mxUnknown[0].cache_control || mxUnknown[0].cache_control.type !== 'ephemeral') {
  fail('the first system block must carry cache_control ephemeral');
}
if (mxUnknown[1].cache_control) fail('the conditional Mexico gender guide must not be part of the cache key');
if (!mxUnknown[1].text.includes('GENDER RULE')) fail('unknown Mexico calls must include the gender guide');
if (mxKnown[0].text.includes('GENDER RULE')) fail('known-gender Mexico calls must not carry the long gender guide');
if (MARKETS['es-MX'].persona.includes('GENDER RULE')) fail('Mexico persona must stay stable without the gender guide');

// --- SSE streaming and JSON fallback ---
if (!reading.includes("body.stream === true")) fail('reading function must opt in to stream only when asked');
if (!reading.includes("body.stream_chunks === true")) fail('reading function must emit chunks only when the client opts in');
if (!reading.includes("text/event-stream")) fail('stream responses must be SSE');
if (!reading.includes("send('meta'")) fail('stream must send cards before the letter finishes');
if (!reading.includes('makeLiveDeltaSink')) fail('stream must forward letter deltas through the shared sink');
if (!reading.includes("send('done'")) fail('stream must persist and finish with a done event');
if (!reading.includes('complete_daily_draw')) fail('daily persistence must stay on the stream path');
if (!reading.includes('rewardInviter')) fail('ask stream must still reward the inviter');
if (!reading.includes('CRISIS_RE.test')) fail('crisis short-circuit must stay ahead of the model call');
if (!api.includes("stream: true")) fail('client must request SSE');
if (!api.includes("stream_chunks: true")) fail('client must opt in to incremental SSE chunks');
if (!api.includes("text/event-stream")) fail('client must detect SSE');
const sse = read('src/lib/sseReading.ts');
if (!sse.includes('data.chunk')) fail('client must append incremental chunk deltas');
if (!sse.includes("typeof data.text === 'string'")) fail('client must still replace on legacy full-text deltas');
if (!api.includes('parseJsonReading')) fail('client must fall back to JSON when the function is not streaming yet');
if (!api.includes('invokeReading')) fail('client must keep a JSON invoke fallback');
if (!home.includes('onMeta')) fail('home must flip the daily card as soon as it is drawn');
if (!view.includes("reading.id === 'streaming'")) fail('ReadingView must render cards while the letter streams');
if (view.includes('opacity: allRevealed ? 1 : 0.15')) fail('full readings must not lock the letter behind a faint opacity');

// --- refusal ---
if (!reading.includes("stop_reason === 'refusal'") || !reading.includes("stopReason === 'refusal'")) {
  fail('both JSON and SSE paths must handle Anthropic refusal');
}
if (!reading.includes('m.refusal')) fail('refusal must return the market fallback, not a 500');
if (!MARKETS['pt-BR'].refusal.includes('Meu bem') || !MARKETS['es-MX'].refusal.includes('Corazón')) {
  fail('refusal copy must stay in the persona voice');
}

// --- daily-path rate-limit speedup ---
const dailyFn = reading.slice(reading.indexOf("body.kind === 'daily'"), reading.indexOf("body.kind === 'year'"));
if (!dailyFn.includes('enforceDailyIpRate')) fail('daily cards must use the cheap IP check');
if (dailyFn.includes('enforceFreeIpRate')) fail('daily cards must not scan RevenueCat or paid packs');
if (dailyFn.includes('playEntitlements') || dailyFn.includes('entitlements(')) {
  fail('daily path must not call RevenueCat');
}
if (!reading.includes('enforceDailyIpRate')) fail('cheap daily rate helper missing');
if (reading.slice(reading.indexOf('async function enforceDailyIpRate'), reading.indexOf('type Drawn')).includes('REVENUECAT')) {
  fail('daily rate helper must not mention RevenueCat');
}

// --- rewrite cap and onboarding speed ---
if (reading.includes('rewrite 2') || reading.includes('attempt 2') || reading.includes(', true, 2)')) {
  fail('unknown-gender rewrite must be capped at one extra generation');
}
if (!onboarding.includes("'address'")) fail('onboarding must ask how to address the person before the first draw');
if (!onboarding.includes('s.addressTitle')) fail('onboarding address step must use market copy');
if (es.includes('mija') || es.includes('mijo')) fail('es-MX UI must not use mija/mijo');
const askFn = onboarding.slice(onboarding.indexOf('const drawFirstReading'), onboarding.indexOf('const drawDailyCard'));
if (!askFn.includes('claimInvite')) fail('onboarding must still claim the invite');
if (askFn.includes('await claimInvite')) fail('the first reading must not wait on claimInvite');
if (!askFn.includes('setAddressPref')) fail('the address choice must be saved before the first reading');

// --- BR/MX prompt parity ---
if (!RULES.includes('(reversed)')) fail('shared RULES must explain reversed Tarot cards');
if (!MARKETS['pt-BR'].persona.includes('A Morte') || !MARKETS['pt-BR'].persona.includes('O Caixão') || !MARKETS['pt-BR'].persona.includes('A Foice')) {
  fail('Brazil persona must reassure on A Morte, O Caixão, and A Foice');
}
if (!MARKETS['es-MX'].persona.includes('La Muerte') || !MARKETS['es-MX'].persona.includes('El Ataúd')) {
  fail('Mexico persona must keep the death-card reassurance');
}
if (!MARKETS['pt-BR'].persona.includes('essa pessoa') || !MARKETS['pt-BR'].persona.includes('Never answer yes or no')) {
  fail('Brazil persona must match the no-mind-reading framing');
}
if (!markets.includes("['Você', 'Essa pessoa', 'O que há do lado dela', 'Para onde vocês vão', 'O conselho']")) {
  fail('Brazil casal positions must describe the dynamic, not the other person\'s feelings');
}
if (pt.includes('Essa pessoa ainda pensa em mim?')) fail('Brazil onboarding suggestions must drop mind-reading questions');
if (!pt.includes('O que há entre essa pessoa e eu?')) fail('Brazil onboarding must use dynamic-focused suggestions');
if (!view.includes('deathReassurance') || !pt.includes('A Morte não anuncia')) {
  fail('Brazil ReadingView must show the death-card reassurance');
}
if (!es.includes('La Muerte no anuncia')) fail('Mexico death-card reassurance must stay');

console.log('speed-stream-quality-test: ok');
