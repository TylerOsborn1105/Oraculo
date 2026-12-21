// Joint streak: a day counts only when both people have drawn. Run:
// node --experimental-strip-types scripts/shared-streak-test.mjs
import { readFileSync } from 'node:fs';
import { nextShared } from '../supabase/functions/_shared/sharedStreak.ts';

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const today = '2026-12-13';
const yesterday = '2026-12-12';
const base = { storedStreak: 0, lastDate: null, today, yesterday };

const first = nextShared({ ...base, meToday: true, partnerToday: true });
if (!first.write || first.streak !== 1 || first.lastDate !== today || !first.both) fail('first shared day');

const again = nextShared({ ...base, meToday: true, partnerToday: true, storedStreak: 4, lastDate: today });
if (again.write || again.streak !== 4) fail('same day does not double count');

const next = nextShared({ ...base, meToday: true, partnerToday: true, storedStreak: 4, lastDate: yesterday });
if (!next.write || next.streak !== 5) fail('consecutive day increments');

const nudge = nextShared({ ...base, meToday: false, partnerToday: true, storedStreak: 4, lastDate: yesterday });
if (nudge.write || !nudge.nudge || nudge.streak !== 4 || nudge.broken) fail('nudge keeps the streak and does not write');

const waiting = nextShared({ ...base, meToday: true, partnerToday: false, storedStreak: 4, lastDate: yesterday });
if (!waiting.waiting || waiting.nudge || waiting.streak !== 4) fail('waiting on the partner');

const broken = nextShared({ ...base, meToday: false, partnerToday: false, storedStreak: 4, lastDate: '2026-12-10' });
if (!broken.broken || broken.streak !== 0 || broken.write) fail('a missed day breaks the streak without a write');

const restart = nextShared({ ...base, meToday: true, partnerToday: true, storedStreak: 4, lastDate: '2026-12-10' });
if (!restart.write || restart.streak !== 1 || restart.broken) fail('both drawing after a break starts at 1');

const grace = nextShared({ ...base, meToday: true, partnerToday: true, storedStreak: 4, lastDate: '2026-12-11', lastSave: null });
if (!grace.write || !grace.saved || grace.streak !== 5) fail('one missed shared day is saved');

const track = readFileSync('src/lib/track.ts', 'utf8');
if (!track.includes("q.get('par')") || !track.includes('PAIR_KEY')) fail('pair links must be captured');
const parBlock = track.slice(track.indexOf('const par'), track.indexOf("const i = q.get('i')"));
if (parBlock.includes('fromUrl')) fail('a pair link must not replace the creator ref (?c=)');
if (!track.includes("q.get('c')") || !track.includes("q.get('i')")) fail('creator and invite params must stay');

const reading = readFileSync('supabase/functions/reading/index.ts', 'utf8');
const pairFn = reading.slice(reading.indexOf("body.kind === 'pair'"), reading.indexOf('const who = personal'));
if (pairFn.includes('free_questions') || pairFn.includes('bonus_questions')) fail('pairing must not touch question credits');

function sharedBlock(path) {
  const text = readFileSync(path, 'utf8');
  const start = text.indexOf('shared: {');
  const end = text.indexOf('arcana: {', start);
  if (start < 0 || end < 0) fail('shared copy missing in ' + path);
  return text.slice(start, end);
}
const pt = sharedBlock('src/markets/pt-BR/index.ts');
const es = sharedBlock('src/markets/es-MX/index.ts');
if (!pt.includes('Falta a sua para a sequência continuar')) fail('pt-BR nudge');
if (!es.includes('Falta la tuya para que la racha siga')) fail('es-MX nudge');
if (!es.includes('Comparte tu racha') || !es.includes("title: 'Racha con alguien'")) fail('es-MX invite wording');
if (!es.includes("kicker: 'Racha compartida'")) fail('es-MX kicker');
if (!es.includes('si los dos voltean')) fail('es-MX los dos');
if (!es.includes('Cuando los dos volteen la carta del día, empieza otra.')) fail('es-MX broken');
if (!es.includes("unnamedCap: 'Alguien'")) fail('es-MX sentence-initial name');
if (!pt.includes("unnamedCap: 'Sua dupla'")) fail('pt-BR sentence-initial name');
if (!es.includes('Racha de ${n} días con')) fail('es-MX day count');
if (!es.includes('${n} días con')) fail('es-MX short day count');
if (/\busted\b|\bvos\b|seguidilla|móvil|\bvale\b|\bguay\b/.test(es)) fail('es-MX shared copy has a banned word');
if (/vocês (duas|dois)|juntas\b|juntos\b/.test(pt)) fail('pt-BR shared copy should not guess gender');
if (/ustedes dos|vosotros|juntas\b|juntos\b/.test(es)) fail('es-MX shared copy should not guess gender');

console.log('shared-streak ok');
