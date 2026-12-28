// WhatsApp friend-share growth loop: localized button copy, teaser-only card,
// ?ref=share attribution, and the existing events insert path.
// Run: node --experimental-strip-types scripts/share-loop-test.mjs
import { readFileSync } from 'node:fs';

function read(path) {
  return readFileSync(path, 'utf8');
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const pt = read('src/markets/pt-BR/index.ts');
const es = read('src/markets/es-MX/index.ts');
const types = read('src/markets/types.ts');
const loop = read('src/lib/shareLoop.ts');
const track = read('src/lib/track.ts');
const story = read('src/lib/storyImage.ts');
const reading = read('src/components/ReadingView.tsx');
const home = read('src/app/index.tsx');
const onboarding = read('src/app/onboarding.tsx');
const paywall = read('src/app/paywall.tsx');
const ask = read('src/app/ask.tsx');
const diary = read('src/app/diary.tsx');
const button = read('src/components/ShareFriendButton.tsx');

if (!pt.includes("friendShare: 'Manda pra uma amiga 💬'")) fail('pt-BR button copy missing');
if (!es.includes("friendShare: 'Mándaselo a una amiga 💬'")) fail('es-MX button copy missing');
if (!pt.includes('meu bem')) fail('pt-BR share copy must stay grandmotherly');
if (!es.includes('corazón')) fail('es-MX share copy must stay Mexican and warm');
if (es.includes('link copiado') || es.includes('Link copiado')) fail('es-MX must say liga, not link');
if (!types.includes('friendShare: string')) fail('Market type must include friendShare');

if (!loop.includes("ref: 'share'")) fail('share URL must carry ?ref=share');
if (!loop.includes("trackNow('share_click'")) fail('share clicks must use trackNow()');
if (!loop.includes('copy_failed')) fail('desktop copy failure must be reported');
if (!loop.includes("how === 'same'")) fail('same-tab WhatsApp must wait to record the click');
if (!loop.includes('navigator.canShare')) fail('mobile path must check canShare files');
if (!loop.includes('wa.me/?text=')) fail('mobile fallback must use wa.me');
if (!loop.includes('web.whatsapp.com/send')) fail('desktop must open WhatsApp Web');
if (!loop.includes("AbortError")) fail('share-sheet cancel must be handled');
if (!loop.includes('if (busy) return') && !loop.includes('if (busy || Date.now() < coolUntil)')) fail('repeated taps must be ignored');
if (!loop.includes('market.links.site')) fail('share links must open the market site');

if (!track.includes("shareRef === 'share'")) fail('captureRef must keep ?ref=share');
if (!track.includes("track('share_visit'")) fail('share visits must be logged');
if (!track.includes("ref !== 'share'")) fail('share must not be treated as a creator code');
if (!track.includes('share_sid_v1')) fail('first share sid must be stored');
if (!track.includes('event_queue_v1')) fail('offline share clicks must be queued');
if (!track.includes('keepalive')) fail('same-tab share clicks must use keepalive');
if (!onboarding.includes('was || !fresh')) fail('onboarding daily reveal must survive the finished reading');
if (!es.includes('Tus cartas te esperan')) fail('es-MX generic teaser title missing');
if (!pt.includes('Suas cartas te esperam')) fail('pt-BR generic teaser title missing');
if (!es.includes('No pude copiar la liga')) fail('es-MX copy-fail toast missing');
if (!pt.includes('Não consegui copiar o link')) fail('pt-BR copy-fail toast missing');
if (!es.includes('Esto apenas empieza')) fail('es-MX teaser line missing');
if (!button.includes('nowrap')) fail('share button must keep the emoji on the same line');

if (!story.includes('makeFriendShareImage')) fail('teaser PNG generator missing');
if (!story.includes("canvas.toBlob((b) => resolve(b), 'image/png')")) fail('friend card must be a PNG');
if (!story.includes('FH = 1350')) fail('friend card must be 1080x1350');
if (story.includes('opts.text') && story.slice(story.indexOf('makeFriendShareImage')).includes('reading.text')) {
  fail('friend card must not draw the reading letter');
}

for (const [file, src] of [
  ['ReadingView', reading],
  ['home', home],
  ['onboarding', onboarding],
  ['paywall', paywall],
  ['ask', ask],
  ['diary', diary],
]) {
  if (!src.includes('ShareFriendButton')) fail(`${file} must show the friend-share button`);
}

if (!ask.includes('out ? <ShareFriendButton')) fail('the ask paywall screen must show the friend-share button');
if (!button.includes('friendShare')) fail('button must use localized friendShare copy');
if (paywall.includes('startCheckout') === false) fail('paywall checkout must stay in place');

console.log('share-loop ok');
