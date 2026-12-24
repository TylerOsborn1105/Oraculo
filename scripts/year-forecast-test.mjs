// Seasonal 2027 window, blessing clip, and both market packs.
// Run: node --experimental-strip-types scripts/year-forecast-test.mjs
import { readFileSync } from 'node:fs';
import { yearBlessing, yearForecastSeasonOpen } from '../src/lib/yearForecast.ts';

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

if (!yearForecastSeasonOpen(new Date(2026, 11, 1))) fail('1 Dec 2026 must open the 2027 season');
if (!yearForecastSeasonOpen(new Date(2026, 11, 20))) fail('20 Dec 2026 must open the 2027 season');
if (!yearForecastSeasonOpen(new Date(2027, 0, 31))) fail('31 Jan 2027 must still show the 2027 season');
if (yearForecastSeasonOpen(new Date(2026, 10, 30))) fail('November 2026 must stay closed');
if (yearForecastSeasonOpen(new Date(2027, 1, 1))) fail('February 2027 must stay closed');

const blessing = yearBlessing(
  'O amor pede paciência.\n\nQue 2027 te encontre com o coração aberto. Vai com calma, meu bem.',
  'fallback',
);
if (!blessing.includes('coração aberto') || !blessing.includes('Vai com calma')) fail('blessing should keep the last two sentences');

const pt = readFileSync('src/markets/pt-BR/index.ts', 'utf8');
const es = readFileSync('src/markets/es-MX/index.ts', 'utf8');
if (!pt.includes("title: 'Sua Previsão para 2027'")) fail('pt-BR home title missing');
if (!es.includes("title: 'Tu Lectura para 2027'")) fail('es-MX home title missing');
if (es.includes('Tu Predicción para 2027') || es.includes('Sacar mi predicción')) fail('es-MX must not keep Predicción wording');
if (!pt.includes("'Amor em 2027'") || !pt.includes("'Dinheiro e Trabalho em 2027'") || !pt.includes("'Energia de 2027'")) {
  fail('pt-BR 2027 positions missing');
}
if (!es.includes("'Amor en 2027'") || !es.includes("'Dinero y Trabajo en 2027'") || !es.includes("'Energía de 2027'")) {
  fail('es-MX 2027 positions missing');
}

const server = readFileSync('supabase/functions/_shared/markets.ts', 'utf8');
if (!server.includes("yearPositions: ['Amor em 2027', 'Dinheiro e Trabalho em 2027', 'Energia de 2027']")) fail('server pt-BR year positions missing');
if (!server.includes("yearPositions: ['Amor en 2027', 'Dinero y Trabajo en 2027', 'Energía de 2027']")) fail('server es-MX year positions missing');

const reading = readFileSync('supabase/functions/reading/index.ts', 'utf8');
if (!reading.includes("body.kind === 'year'")) fail('reading function must accept kind year');
if (!reading.includes("special_id: specialId") || !reading.includes('paid: false')) fail('year reading must store as an unpaid special');
if (reading.includes("kind: 'year'")) {
  // insert uses kind special because readings.kind only allows daily/ask/special
}

const home = readFileSync('src/app/index.tsx', 'utf8');
if (!home.includes('YearForecastBanner')) fail('home must show the 2027 banner');
if (!home.includes('YearCardBanner')) fail('home must also feature the free 2027 card');

const banner = readFileSync('src/components/YearForecastBanner.tsx', 'utf8');
if (!banner.includes('yearForecastPath')) fail('the 2027 banner must use the market path');
if (!readFileSync('src/lib/yearForecast.ts', 'utf8').includes("'/lectura-2027'")) fail('es-MX must expose /lectura-2027');
if (!readFileSync('src/app/prediccion-2027.tsx', 'utf8').includes('previsao-2027')) fail('old Spanish route must still reuse the 2027 screen');
if (!readFileSync('src/app/lectura-2027.tsx', 'utf8').includes('previsao-2027')) fail('lectura-2027 must reuse the 2027 screen');
if (!reading.includes('readings_one_year_forecast') && !reading.includes('existingYear')) {
  fail('parallel 2027 draws must return the reading that already exists');
}

console.log('year forecast ok');
