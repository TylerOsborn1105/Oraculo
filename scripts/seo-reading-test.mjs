// Brazil SEO reading CTAs, combination page, love page, and deck indexes.
// Run: node scripts/seo-reading-test.mjs
import { readFileSync } from 'node:fs';
import { interpretCombination } from './significado/combinar.mjs';
import { PLAIN } from './significado/plain.mjs';

function read(path) {
  return readFileSync(path, 'utf8');
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const cruz = read('public/significado/cigano/36-cruz/index.html');
const julgamento = read('public/significado/tarot/o-julgamento/index.html');
const ciganoIndex = read('public/significado/cigano/index.html');
const tarotIndex = read('public/significado/tarot/index.html');
const combinacoes = read('public/combinacoes-baralho-cigano/index.html');
const amor = read('public/tarot-do-amor-gratis/index.html');
const sitemap = read('public/sitemap.xml');

if (!cruz.includes('<title>Carta 36 do Baralho Cigano: A Cruz | Dona Cida</title>')) fail('cruz title missing number');
if (!cruz.includes('<h1>Carta 36 do Baralho Cigano: A Cruz</h1>')) fail('cruz h1 missing number');
if (!cruz.includes(PLAIN.cigano_36)) fail('cruz plain line missing');
if (cruz.indexOf('class="plain"') > cruz.indexOf('class="lead"')) fail('plain line must come before the poetic intro');
if (!cruz.includes('Quer ver como essa carta se encaixa na sua situação?')) fail('cruz missing reading line');
if (!cruz.includes('/ask?deck=cigano&amp;utm_source=google&amp;utm_medium=organic&amp;utm_content=significado-cigano-36-cruz')) {
  fail('cruz CTA must open a cigano reading with organic UTM');
}
if (!cruz.includes('interpretação de combinações do Baralho Cigano')) fail('cruz missing combinations link');
if (!cruz.includes('todas as 36 cartas do Baralho Cigano')) fail('cruz missing index link');

if (!julgamento.includes(PLAIN.major_20)) fail('julgamento plain line missing');
if (!julgamento.includes('/ask?deck=tarot&amp;utm_source=google&amp;utm_medium=organic&amp;utm_content=significado-tarot-o-julgamento')) {
  fail('julgamento CTA must open a tarot reading with organic UTM');
}
if (!julgamento.includes('todas as 78 cartas do Tarot')) fail('julgamento missing tarot index link');

for (const slug of ['16-estrela', '9-buque', '24-coracao', '14-raposa', '1-cavaleiro']) {
  const html = read(`public/significado/cigano/${slug}/index.html`);
  if (!html.includes('Tirou outras cartas junto com essa? Escolha as suas e veja grátis a <a href="/combinacoes-baralho-cigano">interpretação de combinações do Baralho Cigano</a>.')) {
    fail(`${slug} missing combinations sentence`);
  }
}

for (const path of [
  'public/significado/cigano/24-coracao/index.html',
  'public/significado/cigano/20-jardim/index.html',
  'public/significado/cigano/28-cigano/index.html',
  'public/significado/tarot/as-de-espadas/index.html',
  'public/significado/tarot/tres-de-ouros/index.html',
]) {
  const html = read(path);
  if (!html.includes('Se a sua dúvida é sobre um relacionamento, faça sua primeira <a href="/tarot-do-amor-gratis">leitura de tarot do amor grátis</a> com a sua própria pergunta.')) {
    fail(`${path} missing love reading sentence`);
  }
}

if (!ciganoIndex.includes('id="busca-carta"') || !ciganoIndex.includes(PLAIN.cigano_36)) fail('cigano index missing search or plain lines');
if (!tarotIndex.includes('id="busca-carta"') || !tarotIndex.includes(PLAIN.major_00)) fail('tarot index missing search or plain lines');
if ((ciganoIndex.match(/<li data-busca=/g) || []).length !== 36) fail('cigano index must list 36 cards in HTML');
if ((tarotIndex.match(/<li data-busca=/g) || []).length !== 78) fail('tarot index must list 78 cards in HTML');

if (!combinacoes.includes('rel="canonical" href="https://donacida.app/combinacoes-baralho-cigano"')) fail('combinacoes canonical');
if (!combinacoes.includes('FAQPage')) fail('combinacoes FAQPage missing');
if (!combinacoes.includes('id="carta-1"') || (combinacoes.match(/<option value="cigano_/g) || []).length < 108) {
  fail('combinacoes must offer all 36 cards in the selects');
}
if (!combinacoes.includes('/ask?deck=cigano&amp;utm_source=google')) fail('combinacoes CTA missing cigano UTM');
if (combinacoes.includes('noindex')) fail('combinacoes must not be noindex');

if (!amor.includes('rel="canonical" href="https://donacida.app/tarot-do-amor-gratis"')) fail('amor canonical');
if (!amor.includes('/ask?deck=tarot&amp;utm_source=google&amp;utm_medium=organic&amp;utm_content=tarot-do-amor-gratis&amp;focus=love')) {
  fail('love CTA must open tarot with love focus');
}
if (amor.includes('noindex')) fail('love page must not be noindex');

if (!sitemap.includes('https://donacida.app/combinacoes-baralho-cigano')) fail('sitemap missing combinacoes');
if (!sitemap.includes('https://donacida.app/tarot-do-amor-gratis')) fail('sitemap missing love page');

const cards = {
  cigano_24: { key: 'cigano_24', name: 'O Coração', plain: PLAIN.cigano_24, geral: 'A.', amor: 'B.', trabalho: 'C.', conselho: 'D.', combos: [{ key: 'cigano_25', text: 'Coração e Anel.' }] },
  cigano_25: { key: 'cigano_25', name: 'O Anel', plain: PLAIN.cigano_25, geral: 'E.', amor: 'F.', trabalho: 'G.', conselho: 'H.', combos: [] },
};
const pair = interpretCombination(cards, ['cigano_24', 'cigano_25']);
if (!pair.ok || !pair.paragraphs.join(' ').includes('Coração e Anel')) fail('known combination text missing');
const one = interpretCombination(cards, ['cigano_24']);
if (one.ok) fail('one card must not succeed');
const twice = interpretCombination(cards, ['cigano_24', 'cigano_24']);
if (!twice.ok || !twice.title.includes('dobro')) fail('same card twice must be handled');

console.log('seo-reading-test: ok');
