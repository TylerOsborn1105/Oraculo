// es-US: Doña Lupe for Spanish speakers in the US. Run: node scripts/us-market-test.mjs
import { readFileSync } from 'node:fs';
import { MARKETS } from '../supabase/functions/_shared/markets.ts';
import { PUSH, seasonFor } from '../supabase/functions/_shared/push.ts';
import { isUsTimeZone, lupeMarket } from '../src/markets/usRegion.ts';

const read = (p) => readFileSync(p, 'utf8');
const fail = (m) => { console.error(m); process.exit(1); };

for (const tz of ['America/New_York', 'America/Los_Angeles', 'America/Indiana/Indianapolis', 'America/Puerto_Rico']) if (!isUsTimeZone(tz)) fail(`${tz} is US`);
for (const tz of ['America/Mexico_City', 'America/Tijuana', 'America/Ciudad_Juarez', 'America/Vancouver', 'America/Bogota', '']) if (isUsTimeZone(tz)) fail(`${tz} is not US`);

// ?pais wins and is remembered; a saved answer beats the time zone; blocked storage still answers.
const store = {};
const visit = (search, storage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }) => {
  globalThis.window = { location: { search }, localStorage: storage };
  return lupeMarket();
};
if (visit('?pais=us') !== 'es-US' || visit('') !== 'es-US') fail('pais=us must stick');
if (visit('?c=ana&pais=mx') !== 'es-MX' || visit('?c=ana') !== 'es-MX') fail('pais=mx must stick');
if (visit('?pais=us', { getItem() { throw new Error('blocked'); } }) !== 'es-US') fail('blocked storage');

const us = MARKETS['es-US'], mx = MARKETS['es-MX'];
if (!us.crisisReply.includes('988') || us.crisisReply.includes('800 911') || us.crisis.includes('Línea de la Vida')) fail('US helpline');
if (!mx.crisisReply.includes('800 911 2000') || mx.persona.includes('United States')) fail('Mexico must not change');
if (us.specials !== mx.specials || us.locale !== 'es-MX') fail('US must share the Spanish spreads and card names');

const pack = read('src/markets/es-US/index.ts');
if (pack.includes('crisisNote') && !pack.includes(JSON.stringify(us.crisisReply).slice(1, -1))) fail('client crisisNote and server crisisReply differ');
const strings = [...read('src/markets/es-MX/index.ts').matchAll(/^\s+(\w+):.*\b[Ll]iga\b.*$/gm)].map((m) => m[1]);
for (const key of strings) if (!new RegExp(`\\b${key}:`).test(pack)) fail(`es-US still shows "liga" in ${key}`);
if (/\bliga\b.*',$/im.test(pack)) fail('es-US copy uses "liga"');

const billing = read('supabase/functions/billing/index.ts');
const price = billing.slice(billing.indexOf("'es-US': {"), billing.indexOf('// Card-statement suffix'));
const cents = Object.fromEntries([...price.matchAll(/(\w+): (\d+)/g)].map((m) => [m[1], Number(m[2])]));
if (!price.includes("currency: 'usd'")) fail('US must charge dollars');
if (cents.yearly / 12 >= 300) fail('yearlyBadge says under $3 a month');
if (!pack.includes(`$${cents.reading1 / 100}`) || cents.reading1 !== cents.special || !pack.includes(`$${cents.specials3 / 100}`)) fail('fallbackPrices differ from billing');

if (seasonFor('es-US', '2027-05-07') !== 'madres' || seasonFor('es-US', '2028-05-12') !== 'madres' || seasonFor('es-US', '2028-05-07')) fail("US Mother's Day push");
if (seasonFor('pt-BR', '2028-05-12') !== 'maes' || seasonFor('es-MX', '2028-05-07') !== 'madres') fail('Brazil and Mexico pushes must not move');
for (const id of Object.values({ a: 'virada', b: 'sanvalentin', c: 'madres' })) if (!PUSH['es-US'].seasons[id]) fail(`missing push ${id}`);
for (const f of ['terminos', 'privacidad', 'creadores', 'terminos-creadores']) if (/MXN|SPEI|800 911/.test(read(`markets/es-MX/static/${f}-eeuu.html`))) fail(`${f}-eeuu has Mexican terms`);
console.log('es-US market ok');
