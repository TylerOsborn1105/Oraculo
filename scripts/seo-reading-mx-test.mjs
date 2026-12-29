// Mexico SEO reading CTAs, combination page, love page, 36-vs-48 explainer, and deck indexes.
// Run: node scripts/seo-reading-mx-test.mjs
import { readFileSync } from 'node:fs';
import { interpretCombination } from './significados/combinar.mjs';
import { PLAIN } from './significados/plain.mjs';

function read(path) {
  return readFileSync(path, 'utf8');
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const cruz = read('markets/es-MX/static/significados/baraja-gitana/la-cruz/index.html');
const juicio = read('markets/es-MX/static/significados/tarot/el-juicio/index.html');
const oros = read('markets/es-MX/static/significados/tarot/cuatro-de-oros/index.html');
const muerte = read('markets/es-MX/static/significados/tarot/la-muerte/index.html');
const gitanaIndex = read('markets/es-MX/static/significados/baraja-gitana/index.html');
const tarotIndex = read('markets/es-MX/static/significados/tarot/index.html');
const combinaciones = read('markets/es-MX/static/combinaciones-baraja-gitana/index.html');
const amor = read('markets/es-MX/static/tarot-del-amor-gratis/index.html');
const baraja36 = read('markets/es-MX/static/baraja-gitana-36-cartas/index.html');
const gratis = read('markets/es-MX/static/tarot-gratis/index.html');
const sitemap = read('markets/es-MX/static/sitemap.xml');
const brazilCruz = read('public/significado/cigano/36-cruz/index.html');
const brazilSitemap = read('public/sitemap.xml');

if (!cruz.includes('<title>Carta 36 de la Baraja Gitana: La Cruz | Doña Lupe</title>')) fail('cruz title missing number');
if (!cruz.includes('<h1>Carta 36 de la Baraja Gitana: La Cruz</h1>')) fail('cruz h1 missing number');
if (!cruz.includes(PLAIN.cigano_36)) fail('cruz plain line missing');
if (cruz.indexOf('class="plain"') > cruz.indexOf('class="lead"')) fail('plain line must come before the poetic intro');
if (!cruz.includes('/ask?deck=cigano&amp;utm_source=google&amp;utm_medium=organic&amp;utm_content=significados-baraja-gitana-la-cruz')) {
  fail('cruz CTA must open a gitana reading with organic UTM');
}
if (!cruz.includes('interpretación de combinaciones de la Baraja Gitana')) fail('cruz missing combinations link');
if (!cruz.includes('las 36 cartas de la Baraja Gitana')) fail('cruz missing index link');
if (!cruz.includes('hreflang="es-MX"')) fail('cruz missing hreflang');
if (!cruz.includes('rel="canonical" href="https://donalupe.app/significados/baraja-gitana/la-cruz"')) fail('cruz canonical');

if (!juicio.includes(PLAIN.major_20)) fail('juicio plain line missing');
if (!juicio.includes('/ask?deck=tarot&amp;utm_source=google&amp;utm_medium=organic&amp;utm_content=significados-tarot-el-juicio')) {
  fail('juicio CTA must open a tarot reading with organic UTM');
}
if (!oros.includes('<title>Cuatro de Oros en el Tarot: significado | Doña Lupe</title>')) fail('cuatro de oros title');
if (!muerte.includes('arcano 13')) fail('la muerte title missing arcana number');

for (const slug of ['las-estrellas', 'el-ramo', 'el-corazon', 'el-zorro', 'el-jinete']) {
  const html = read(`markets/es-MX/static/significados/baraja-gitana/${slug}/index.html`);
  if (!html.includes('interpretación de combinaciones de la Baraja Gitana')) fail(`${slug} missing combinations sentence`);
}

for (const path of [
  'markets/es-MX/static/significados/baraja-gitana/el-corazon/index.html',
  'markets/es-MX/static/significados/baraja-gitana/el-jardin/index.html',
  'markets/es-MX/static/significados/baraja-gitana/el-caballero/index.html',
  'markets/es-MX/static/significados/tarot/as-de-espadas/index.html',
  'markets/es-MX/static/significados/tarot/tres-de-oros/index.html',
]) {
  const html = read(path);
  if (!html.includes('lectura de tarot del amor gratis')) fail(`${path} missing love reading sentence`);
}

if (!gitanaIndex.includes('id="busca-carta"') || !gitanaIndex.includes(PLAIN.cigano_36)) fail('gitana index missing search or plain lines');
if (!tarotIndex.includes('id="busca-carta"') || !tarotIndex.includes(PLAIN.major_00)) fail('tarot index missing search or plain lines');
if (!tarotIndex.includes('h2.hidden = Boolean(q) && !any')) fail('tarot index search must hide empty suit headings');
if ((gitanaIndex.match(/<li data-busca=/g) || []).length !== 36) fail('gitana index must list 36 cards in HTML');
if ((tarotIndex.match(/<li data-busca=/g) || []).length !== 78) fail('tarot index must list 78 cards in HTML');
if (!gitanaIndex.includes('/ask?deck=cigano&amp;utm_source=google')) fail('gitana index CTA must open gitana');
if (!tarotIndex.includes('/ask?deck=tarot&amp;utm_source=google')) fail('tarot index CTA must open tarot');

if (!combinaciones.includes('rel="canonical" href="https://donalupe.app/combinaciones-baraja-gitana"')) fail('combinaciones canonical');
if (!combinaciones.includes('FAQPage')) fail('combinaciones FAQPage missing');
if (!combinaciones.includes('id="carta-1"') || (combinaciones.match(/<option value="cigano_/g) || []).length < 108) {
  fail('combinaciones must offer all 36 cards in the selects');
}
if (!combinaciones.includes('/ask?deck=cigano&amp;utm_source=google')) fail('combinaciones CTA missing gitana UTM');
if (combinaciones.includes('noindex')) fail('combinaciones must not be noindex');
if (!combinaciones.includes('Esta no es la baraja española de 48')) fail('combinaciones must say this is not the 48-card deck');

if (!amor.includes('rel="canonical" href="https://donalupe.app/tarot-del-amor-gratis"')) fail('amor canonical');
if (!amor.includes('/ask?deck=tarot&amp;utm_source=google&amp;utm_medium=organic&amp;utm_content=tarot-del-amor-gratis&amp;focus=love')) {
  fail('love CTA must open tarot with love focus');
}
if (amor.includes('noindex')) fail('love page must not be noindex');
if (!amor.includes('href="/tarot-gratis"')) fail('love page must point general free tarot back to /tarot-gratis');
if (/amarre|regresar al ex|traer de vuelta/i.test(amor)) fail('love page must not promise return or amarres');

if (!baraja36.includes('rel="canonical" href="https://donalupe.app/baraja-gitana-36-cartas"')) fail('36-card explainer canonical');
if (!baraja36.includes('Aquí no ofrezco la de 48') && !baraja36.includes('no ofrezco la de 48')) fail('explainer must say we do not offer the 48-card deck');
if (!baraja36.includes('/ask?deck=cigano&amp;utm_source=google')) fail('explainer CTA must open gitana');
if (!gratis.includes('href="/tarot-del-amor-gratis"')) fail('tarot-gratis must link the love page without replacing itself');
if (!gratis.includes('/ask?deck=tarot&amp;utm_source=google')) fail('tarot-gratis CTA must start a tarot reading');

if (!sitemap.includes('https://donalupe.app/combinaciones-baraja-gitana')) fail('sitemap missing combinaciones');
if (!sitemap.includes('https://donalupe.app/tarot-del-amor-gratis')) fail('sitemap missing love page');
if (!sitemap.includes('https://donalupe.app/baraja-gitana-36-cartas')) fail('sitemap missing 36-card explainer');

if (!brazilCruz.includes('Carta 36 do Baralho Cigano: A Cruz')) fail('Brazil cruz page must stay unchanged');
if (brazilSitemap.includes('donalupe.app') || brazilSitemap.includes('tarot-del-amor-gratis')) fail('Brazil sitemap must stay Brazil-only');
if (brazilCruz.includes('Doña Lupe') || brazilCruz.includes('Baraja Gitana')) fail('Brazil card page must not pick up Mexico copy');

const cards = {
  cigano_24: { key: 'cigano_24', name: 'El Corazón', plain: PLAIN.cigano_24, geral: 'A.', amor: 'B.', trabajo: 'C.', consejo: 'D.', combos: [{ key: 'cigano_25', text: 'Corazón y Anillo.' }] },
  cigano_25: { key: 'cigano_25', name: 'El Anillo', plain: PLAIN.cigano_25, geral: 'E.', amor: 'F.', trabajo: 'G.', consejo: 'H.', combos: [] },
};
const pair = interpretCombination(cards, ['cigano_24', 'cigano_25']);
if (!pair.ok || !pair.paragraphs.join(' ').includes('Corazón y Anillo')) fail('known combination text missing');
const one = interpretCombination(cards, ['cigano_24']);
if (one.ok) fail('one card must not succeed');
const twice = interpretCombination(cards, ['cigano_24', 'cigano_24']);
if (!twice.ok || !twice.title.includes('doble')) fail('same card twice must be handled');

console.log('seo-reading-mx-test: ok');
