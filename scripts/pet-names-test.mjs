// pt-BR pet-name pacing: at most 1 in 4, no consecutive uses, rotate, gender-safe.
// Run: node --experimental-strip-types scripts/pet-names-test.mjs
import { readFileSync } from 'node:fs';
import {
  enforcePetNames,
  hasPetName,
  petNameInstruction,
  petNamesFor,
  petNamesIn,
  planPetName,
} from '../supabase/functions/_shared/petNames.ts';
import { MARKETS } from '../supabase/functions/_shared/markets.ts';

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const reading = readFileSync('supabase/functions/reading/index.ts', 'utf8');
const markets = readFileSync('supabase/functions/_shared/markets.ts', 'utf8');

if (!reading.includes("from '../_shared/petNames.ts'")) fail('reading function must use the pet-name guard');
if (!reading.includes("m.locale === 'pt-BR'")) fail('pet-name guard must be gated on pt-BR');
if (!reading.includes('planPetName')) fail('reading function must plan the pet name from recent readings');
if (!reading.includes('enforcePetNames')) fail('reading function must strip leftover pet names');
if (!reading.includes('petNameInstruction')) fail('reading function must tell the model the pet-name plan');
if (MARKETS['es-MX'].persona.includes('Pet names this time')) fail('es-MX persona must stay unchanged');
if (!MARKETS['es-MX'].persona.includes('"corazón", "mi vida", or "cielo"')) {
  fail('es-MX persona pet-name line must stay unchanged');
}
if (MARKETS['pt-BR'].persona.includes('affectionate ("meu bem", "minha flor", "querida")')) {
  fail('pt-BR persona must stop priming a pet name on every reading');
}
if (!MARKETS['pt-BR'].persona.includes('Most readings use none')) {
  fail('pt-BR persona must say most readings use no pet name');
}
if (!MARKETS['pt-BR'].crisisReply.includes('Meu bem') || !MARKETS['pt-BR'].crisisReply.includes('minha flor')) {
  fail('crisis reply must stay unchanged');
}
if (!markets.includes('do not use "querida"/"querido"')) {
  fail('shared gender rules must stay in place');
}

if (petNamesFor('f').join() !== 'meu bem,minha flor,querida,filha') fail('feminine set');
if (petNamesFor('m').join() !== 'meu bem,minha flor,querido,filho') fail('masculine set');
if (petNamesFor(null).join() !== 'meu bem,minha flor') fail('unknown gender must use only neutral pet names');
if (petNamesFor('n').join() !== 'meu bem,minha flor') fail('explicit neutral must use only neutral pet names');

if (!hasPetName('Meu bem, as cartas falam de pausa.')) fail('opening meu bem must count');
if (!hasPetName('Olha o presente, minha flor.')) fail('closing minha flor must count');
if (!hasPetName('Escuta, querida, o caminho pede calma.')) fail('vocative querida must count');
if (hasPetName('Você é querida por quem está perto.')) fail('adjective querida is not a pet name');
if (hasPetName('A carta fala da sua filha e do trabalho.')) fail('sua filha is not a pet name');
if (!hasPetName('Filha, o dia pede um passo curto.')) fail('vocative filha must count');

const firstF = planPetName([], 'f');
if (firstF.allowed !== 'meu bem') fail('first feminine reading may open with meu bem');
const blocked = planPetName(['Meu bem, as cartas pedem pausa hoje.'], 'f');
if (blocked.allowed !== null) fail('a pet name in the previous reading must block the next one');
const stillBlocked = planPetName(['As cartas pedem um passo curto.', 'Meu bem, olha o presente.'], 'f');
if (stillBlocked.allowed !== null) fail('must wait until 3 readings have passed');
const allowedAgain = planPetName([
  'Terceira leitura sem apelido.',
  'Segunda leitura sem apelido.',
  'Primeira leitura sem apelido.',
  'Meu bem, a primeira teve apelido.',
], 'f');
if (allowedAgain.allowed !== 'minha flor') fail('next allowed name must rotate away from meu bem');

const unknownPlan = planPetName([
  'Sem apelido.',
  'Sem apelido.',
  'Sem apelido.',
  'Meu bem, abertura.',
], null);
if (unknownPlan.allowed !== 'minha flor') fail('unknown gender rotates among neutral names');
if (unknownPlan.allowed === 'querida' || unknownPlan.allowed === 'filha') {
  fail('unknown gender must never be offered a gendered pet name');
}

if (!petNameInstruction({ allowed: null }).includes('use none')) fail('deny instruction');
if (!petNameInstruction({ allowed: 'minha flor' }).includes('minha flor')) fail('allow instruction');

const stripped = enforcePetNames('Meu bem, as cartas falam de pausa. Olha o presente, querida.', { allowed: null });
if (hasPetName(stripped)) fail('denied readings must lose every pet name: ' + stripped);
if (!/^As cartas falam de pausa/.test(stripped)) fail('stripping an opening pet name must keep a natural sentence: ' + stripped);

const kept = enforcePetNames('Minha flor, o dia pede calma. Depois, meu bem, respira.', { allowed: 'minha flor' });
if (petNamesIn(kept).join() !== 'minha flor') fail('allowed name may stay once, extras must go: ' + kept);

const family = enforcePetNames('A carta fala da sua filha e do trabalho.', { allowed: null });
if (family !== 'A carta fala da sua filha e do trabalho.') fail('must not strip family wording: ' + family);

// Simulate 12 readings where the model always tries to use a pet name.
function simulate(addressPref) {
  const history = [];
  const used = [];
  for (let i = 0; i < 12; i++) {
    const plan = planPetName(history, addressPref);
    const draft = plan.allowed
      ? `${plan.allowed[0].toUpperCase()}${plan.allowed.slice(1)}, leitura ${i + 1} pede um passo curto.`
      : `Meu bem, leitura ${i + 1} pede um passo curto, querida.`;
    const text = enforcePetNames(draft, plan);
    history.unshift(text);
    used.push(petNamesIn(text));
  }
  return used;
}

for (const pref of ['f', null]) {
  const used = simulate(pref);
  const withName = used.filter((n) => n.length).length;
  if (withName > 3) fail(`${pref ?? 'unknown'}: ${withName}/12 readings had a pet name`);
  for (let i = 1; i < used.length; i++) {
    if (used[i].length && used[i - 1].length) fail(`${pref ?? 'unknown'}: consecutive readings both had a pet name`);
    if (used[i][0] && used[i - 1][0] && used[i][0] === used[i - 1][0]) {
      fail(`${pref ?? 'unknown'}: same pet name twice in a row`);
    }
  }
  const names = used.flat();
  for (let i = 1; i < names.length; i++) {
    if (names[i] === names[i - 1]) fail(`${pref ?? 'unknown'}: rotated name repeated`);
  }
  if (pref == null && names.some((n) => n === 'querida' || n === 'filha' || n === 'querido' || n === 'filho')) {
    fail('unknown gender simulation used a gendered pet name');
  }
}

console.log('pet-names-test: ok');
