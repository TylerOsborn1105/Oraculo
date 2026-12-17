// Major Arcana discovery: only major_00–major_21, reversals count, cigano does not.
// Run: node --experimental-strip-types scripts/arcana-test.mjs
import { readFileSync } from 'node:fs';
import { ARCANA_COUNT, isMajorKey, majorKey, majorsIn, mergeMajors } from '../src/lib/arcana.ts';

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

if (ARCANA_COUNT !== 22) fail('there are 22 major arcana');
if (majorKey(0) !== 'major_00' || majorKey(21) !== 'major_21') fail('key padding');
if (isMajorKey('major_22') || isMajorKey('wands_01') || isMajorKey('cigano_01')) fail('rejected non-majors');

const fromSpread = majorsIn([
  { key: 'wands_01' },
  { key: 'major_10' },
  { key: 'major_00' },
  { key: 'major_10' },
  { key: 'cigano_24' },
]);
if (fromSpread.join() !== 'major_00,major_10') fail('spread filter: ' + fromSpread.join());

const merged = mergeMajors(['major_02', 'nope'], [{ key: 'major_21' }, { key: 'cups_03' }]);
if (merged.join() !== 'major_02,major_21') fail('merge: ' + merged.join());

const pt = readFileSync('src/markets/pt-BR/index.ts', 'utf8');
const es = readFileSync('src/markets/es-MX/index.ts', 'utf8');
if (!pt.includes("kicker: 'Jornada dos 22 Arcanos'")) fail('pt-BR journey title');
if (!pt.includes('/22 arcanos descobertos')) fail('pt-BR count phrase');
if (!es.includes("kicker: 'Jornada de los 22 Arcanos'")) fail('es-MX journey title');
if (!es.includes('/22 Arcanos Mayores descubiertos')) fail('es-MX count phrase');
if (!es.includes("hidden: 'Arcano sin descubrir'")) fail('es-MX hidden label');
if (!es.includes('Arcanos Mayores')) fail('es-MX should name the Arcanos Mayores');

console.log('arcana ok');
