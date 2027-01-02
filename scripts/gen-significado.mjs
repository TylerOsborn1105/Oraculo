/**
 * Builds static Baralho Cigano and Tarot meaning pages from scripts/significado/*.mjs
 * into public/significado/, and refreshes public/sitemap.xml.
 *
 * Run: node scripts/gen-significado.mjs
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CIGANO } from './significado/cigano.mjs';
import { TAROT } from './significado/tarot.mjs';
import { PLAIN } from './significado/plain.mjs';
import { interpretCombination } from './significado/combinar.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'significado');
const SITE = 'https://donacida.app';
const CONTENT_DATE = '2026-12-29';
const LOVE_KEYS = new Set(['cigano_24', 'cigano_20', 'cigano_28', 'swords_01', 'pentacles_03']);

const COPY = Object.fromEntries([...CIGANO, ...TAROT].map((c) => [c.key, c]));

function loadNames() {
  const src = readFileSync(join(ROOT, 'src/markets/pt-BR/deckNames.ts'), 'utf8');
  const names = {};
  for (const m of src.matchAll(/"((?:cigano|major|wands|cups|swords|pentacles)_\d+)": "([^"]+)"/g)) {
    names[m[1]] = m[2];
  }
  return names;
}

const NAMES = loadNames();

function slugify(s) {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function deckOf(key) {
  return key.startsWith('cigano_') ? 'cigano' : 'tarot';
}

function numberOf(key) {
  return Number(key.split('_')[1]);
}

function cardSlug(key) {
  const name = NAMES[key];
  if (!name) throw new Error(`missing pt-BR name for ${key}`);
  if (key.startsWith('cigano_')) {
    const bare = name.replace(/^(?:Os|As|O|A)\s+/u, '');
    return `${numberOf(key)}-${slugify(bare)}`;
  }
  return slugify(name);
}

function cardPath(key) {
  return `/significado/${deckOf(key)}/${cardSlug(key)}`;
}

function imagePath(key) {
  return key.startsWith('cigano_') ? `/cards/cigano/${key}.jpg` : `/cards/tarot/${key}.jpg`;
}

function jpegSize(file) {
  const data = readFileSync(file);
  let i = 2;
  while (i < data.length - 8) {
    if (data[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = data[i + 1];
    if (marker >= 0xc0 && marker <= 0xc2) {
      const h = data.readUInt16BE(i + 5);
      const w = data.readUInt16BE(i + 7);
      return { w, h };
    }
    if (marker === 0xd8 || marker === 0xd9) {
      i += 2;
      continue;
    }
    const seglen = data.readUInt16BE(i + 2);
    i += 2 + seglen;
  }
  throw new Error(`no jpeg size in ${file}`);
}

function fontUrl(prefix) {
  const file = readdirSync(join(ROOT, 'public', 'fonts')).find((n) => n.startsWith(prefix) && n.endsWith('.woff2'));
  if (!file) throw new Error(`missing font ${prefix}`);
  return `/fonts/${file}`;
}

const FONT_DISPLAY = fontUrl('IMFellEnglish_400Regular.');
const FONT_BODY = fontUrl('EBGaramond_400Regular.');
const FONT_ITALIC = fontUrl('EBGaramond_400Regular_Italic.');

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function words(s) {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function wordCount(s) {
  return words(s).length;
}

function sequences(text, n) {
  const w = words(text);
  const set = new Set();
  for (let i = 0; i <= w.length - n; i += 1) set.add(w.slice(i, i + n).join(' '));
  return set;
}

function bodyText(copy) {
  const parts = [copy.intro, copy.geral, copy.amor, copy.trabalho, copy.conselho];
  if (copy.upright) parts.push(copy.upright, copy.reversed);
  if (copy.combos) parts.push(...copy.combos.map((c) => c.text));
  parts.push(...copy.faqs.flatMap((f) => [f.q, f.a]));
  return parts.join('\n');
}

function validate(order) {
  const errors = [];
  const nameKeys = Object.keys(NAMES);
  const copyKeys = Object.keys(COPY);
  for (const key of nameKeys) {
    if (!COPY[key]) errors.push(`no copy for ${key} (${NAMES[key]})`);
  }
  for (const key of copyKeys) {
    if (!NAMES[key]) errors.push(`copy for unknown key ${key}`);
  }
  if (nameKeys.length !== 114) errors.push(`expected 114 names, got ${nameKeys.length}`);

  const slugs = new Map();
  for (const key of nameKeys) {
    const slug = `${deckOf(key)}/${cardSlug(key)}`;
    if (slugs.has(slug)) errors.push(`slug clash ${slug}: ${slugs.get(slug)} and ${key}`);
    slugs.set(slug, key);
  }

  const descriptions = new Map();
  for (const key of order) {
    const c = COPY[key];
    const name = NAMES[key];
    const cigano = key.startsWith('cigano_');
    const need = [
      ['intro', 28],
      ['geral', 55],
      ['amor', 40],
      ['trabalho', 40],
      ['conselho', 22],
    ];
    for (const [field, min] of need) {
      const n = wordCount(c[field] || '');
      if (n < min) errors.push(`${key} ${field} has ${n} words (min ${min})`);
    }
    if (cigano) {
      if (!c.combos || c.combos.length < 3) errors.push(`${key} needs at least 3 combinations`);
      const seen = new Set();
      for (const combo of c.combos || []) {
        if (!NAMES[combo.key]) errors.push(`${key} combo points at unknown ${combo.key}`);
        if (combo.key === key) errors.push(`${key} combo points at itself`);
        if (seen.has(combo.key)) errors.push(`${key} repeated combo ${combo.key}`);
        seen.add(combo.key);
        if (wordCount(combo.text) < 22) errors.push(`${key} combo ${combo.key} is thin (${wordCount(combo.text)} words)`);
      }
      if (c.upright || c.reversed) errors.push(`${key} should not use upright/reversed`);
    } else {
      if (wordCount(c.upright || '') < 40) errors.push(`${key} upright is thin`);
      if (wordCount(c.reversed || '') < 40) errors.push(`${key} reversed is thin`);
      if (c.combos) errors.push(`${key} tarot page should not use cigano combinations`);
    }
    if (!c.faqs || c.faqs.length < 2 || c.faqs.length > 3) errors.push(`${key} needs 2 or 3 faqs`);
    for (const f of c.faqs || []) {
      if (wordCount(f.q) < 4) errors.push(`${key} faq question too short`);
      if (wordCount(f.a) < 24) errors.push(`${key} faq answer thin (${wordCount(f.a)})`);
    }
    const desc = metaDescription(key);
    if (desc.length < 90 || desc.length > 160) errors.push(`${key} description length ${desc.length}`);
    if (descriptions.has(desc)) errors.push(`duplicate description ${key} and ${descriptions.get(desc)}`);
    descriptions.set(desc, key);
    const blob = `${c.intro} ${c.geral} ${c.amor} ${c.trabalho} ${c.conselho} ${c.upright || ''} ${c.reversed || ''} ${desc}`.toLowerCase();
    if (/\blorem\b|\bplaceholder\b|\btbd\b|\bxxx\b/.test(blob)) {
      errors.push(`${key} looks unfinished`);
    }
    for (const banned of ['garantido', 'garantimos', 'vai enriquecer', 'cura certa', 'diagnóstico', 'diagnostico']) {
      if (blob.includes(banned)) errors.push(`${key} contains banned phrase "${banned}"`);
    }
    if (!blob.includes(name.split(' ').slice(-1)[0].toLowerCase()) && !c.intro.toLowerCase().includes(name.toLowerCase().replace(/^(?:os|as|o|a)\s+/, '').slice(0, 4))) {
      // Names are almost always in the intro; the h1 already contains the name.
    }
    if (!c.intro.includes(name.replace(/^(?:Os|As|O|A)\s+/, '').split(' ')[0].slice(0, 3)) && !`${c.intro} ${c.geral}`.toLowerCase().includes(name.toLowerCase())) {
      errors.push(`${key} never names ${name}`);
    }
    const plain = PLAIN[key] || '';
    if (plain.length < 28 || plain.length > 110) errors.push(`${key} plain length ${plain.length}`);
    if (!/[.!?]$/.test(plain)) errors.push(`${key} plain must end with punctuation`);
  }
  for (const key of Object.keys(PLAIN)) {
    if (!COPY[key]) errors.push(`plain for unknown key ${key}`);
  }
  if (Object.keys(PLAIN).length !== 114) errors.push(`expected 114 plain lines, got ${Object.keys(PLAIN).length}`);

  const seqs = order.map((key) => ({ key, set: sequences(bodyText(COPY[key]), 8) }));
  for (let i = 0; i < seqs.length; i += 1) {
    for (let j = i + 1; j < seqs.length; j += 1) {
      let shared = 0;
      let sample = '';
      for (const s of seqs[i].set) {
        if (seqs[j].set.has(s)) {
          shared += 1;
          if (!sample) sample = s;
        }
      }
      if (shared >= 2) errors.push(`near-duplicate ${seqs[i].key} ~ ${seqs[j].key} (${shared} shared 8-grams, e.g. "${sample}")`);
    }
  }

  if (errors.length) {
    console.error(errors.slice(0, 80).join('\n'));
    console.error(`\n${errors.length} content error(s)`);
    process.exit(1);
  }
}

const CSS = `
@font-face { font-family: "IM Fell English"; src: url("${FONT_DISPLAY}") format("woff2"); font-weight: 400; font-style: normal; font-display: swap; }
@font-face { font-family: "EB Garamond"; src: url("${FONT_BODY}") format("woff2"); font-weight: 400; font-style: normal; font-display: swap; }
@font-face { font-family: "EB Garamond"; src: url("${FONT_ITALIC}") format("woff2"); font-weight: 400; font-style: italic; font-display: swap; }
:root { color-scheme: light; }
* { box-sizing: border-box; }
html { background-color: #F3EBDD; background-image: radial-gradient(140% 100% at 50% 40%, rgba(243,235,221,0) 62%, rgba(168,132,84,0.08) 100%), url("/paper.png"); background-repeat: no-repeat, repeat; background-size: 100% 100%, 192px 192px; }
body { font-family: "EB Garamond", Georgia, serif; font-size: 19px; max-width: 680px; margin: 0 auto; padding: 28px 22px 72px; line-height: 1.6; color: #211B17; background: transparent; }
h1, h2, h3 { font-family: "IM Fell English", Georgia, serif; font-weight: normal; line-height: 1.25; }
h1 { font-size: 2rem; margin: 0.2rem 0 0.6rem; }
h2 { font-size: 1.35rem; margin: 2rem 0 0.4rem; color: #7E2A26; }
h3 { font-size: 1.15rem; margin: 1.2rem 0 0.2rem; }
p { margin: 0.55rem 0; }
a { color: #7E2A26; }
.skip { position: absolute; left: -999px; top: 0; background: #F3EBDD; padding: 8px 12px; }
.skip:focus { left: 12px; top: 12px; z-index: 2; }
.brand { font-family: "IM Fell English", Georgia, serif; font-size: 1.35rem; margin: 0; }
.brand a { color: #7E2A26; text-decoration: none; display: inline-flex; align-items: center; min-height: 44px; min-width: 44px; }
.crumb { font-style: italic; color: #5A4E44; margin: 0.15rem 0 0; font-size: 0.95rem; }
.crumb a { color: #5A4E44; display: inline-flex; align-items: center; min-height: 44px; min-width: 44px; }
.meta a { display: inline-flex; align-items: center; min-height: 44px; min-width: 44px; }
a:focus-visible, button:focus-visible { outline: 2px solid #7E2A26; outline-offset: 2px; }
figure.card { margin: 1rem 0 0.2rem; }
figure.card img { width: 168px; height: auto; display: block; border: 1px solid #211B17; box-shadow: 0 0 0 4px #F7F1E6, 0 0 0 5px #7E2A26, 0 1px 1px rgba(33,27,23,0.05), 0 6px 14px rgba(33,27,23,0.1); background: #E7D3B0; }
figcaption { font-style: italic; color: #5A4E44; font-size: 0.95rem; margin-top: 0.55rem; }
.cta { display: block; text-align: center; background: #7E2A26; color: #F3EBDD; text-decoration: none; padding: 14px 18px; margin: 1.6rem 0 0.4rem; font-family: "IM Fell English", Georgia, serif; font-size: 1.28rem; line-height: 1.3; }
.cta:hover, .cta:focus { background: #5E1E1B; }
.pager { display: flex; justify-content: space-between; gap: 16px; margin-top: 1.4rem; font-size: 1.05rem; }
.pager a { text-decoration: none; }
.pager a:hover { text-decoration: underline; }
.note { border: 1px solid #211B17; outline: 1px solid #211B17; outline-offset: 3px; padding: 14px 18px; margin-top: 2.2rem; font-style: italic; }
.meta { font-style: italic; color: #5A4E44; }
ul.cards, ul.plain { padding: 0; margin: 0.4rem 0 0; list-style: none; }
ul.cards li { border-bottom: 1px solid rgba(126,42,38,0.28); }
ul.cards a { display: flex; gap: 14px; align-items: baseline; padding: 9px 0; color: #211B17; text-decoration: none; }
ul.cards a:hover, ul.cards a:focus { color: #7E2A26; }
ul.cards .n { font-variant-numeric: tabular-nums; min-width: 1.6rem; color: #7E2A26; font-family: "IM Fell English", Georgia, serif; }
ul.cards .txt { display: flex; flex-direction: column; gap: 2px; }
ul.cards .resumo { font-size: 0.95rem; color: #5A4E44; font-style: italic; }
.lead { font-size: 1.12rem; }
.plain { font-size: 1.18rem; margin: 0.2rem 0 0.8rem; }
.cta-note { margin: 0.2rem 0 1rem; }
.cta-top { margin-top: 0.8rem; }
.busca { margin: 1.2rem 0 0.6rem; }
.busca label { display: block; margin-bottom: 0.35rem; }
input:focus-visible, select:focus-visible, textarea:focus-visible { outline: 2px solid #7E2A26; outline-offset: 2px; }
.busca input { width: 100%; font: inherit; font-size: 1.05rem; padding: 10px 12px; border: 1px solid #211B17; background: rgba(233,221,200,0.78); color: #211B17; }
.busca .hint { font-style: italic; color: #5A4E44; font-size: 0.95rem; }
.escolhe { margin: 0.8rem 0 0.4rem; }
.escolhe label { display: block; margin: 0.7rem 0 0.3rem; }
.escolhe select { width: 100%; font: inherit; font-size: 1.05rem; padding: 10px 12px; border: 1px solid #211B17; background: rgba(233,221,200,0.78); color: #211B17; min-height: 44px; }
.acoes { display: flex; flex-wrap: wrap; gap: 10px; margin: 0.6rem 0 1rem; }
.acoes button { font: inherit; padding: 10px 14px; border: 1px solid #7E2A26; background: #7E2A26; color: #F3EBDD; min-height: 44px; }
.acoes button.sec { background: rgba(233,221,200,0.78); color: #7E2A26; }
.aviso { border: 1px solid #7E2A26; padding: 10px 12px; }
#leitura { margin-top: 1rem; }
@media (max-width: 420px) {
  body { padding: 22px 16px 64px; font-size: 18.5px; }
  h1 { font-size: 1.72rem; }
}
`.trim();

function shell({ title, description, canonical, image, imageAlt, jsonLd, body, ogType = 'article', extraScript = '' }) {
  const img = image ? `${SITE}${image}` : `${SITE}/dona-cida.jpg`;
  const alt = imageAlt || 'Dona Cida';
  const ld = JSON.stringify(jsonLd).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta name="theme-color" content="#F3EBDD">
<meta property="og:type" content="${ogType}">
<meta property="og:locale" content="pt_BR">
<meta property="og:site_name" content="Dona Cida">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:image:alt" content="${esc(alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(img)}">
<link rel="preload" href="${FONT_DISPLAY}" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${FONT_BODY}" as="font" type="font/woff2" crossorigin>
<script type="application/ld+json">${ld}</script>
<style>
${CSS}
</style>
</head>
<body>
<a class="skip" href="#conteudo">Ir para o conteúdo</a>
<header>
  <p class="brand"><a data-home href="/">Dona Cida</a></p>
</header>
<main id="conteudo">
${body}
</main>
<script>
(function () {
  var c = new URLSearchParams(location.search).get('c');
  if (!c || !/^[a-z0-9_-]{2,30}$/i.test(c)) return;
  var q = '?c=' + encodeURIComponent(c.toLowerCase());
  document.querySelectorAll('[data-home]').forEach(function (a) { a.setAttribute('href', '/' + q); });
  document.querySelectorAll('a[href^="/significado"], a[href^="/tarot-gratis"], a[href^="/combinacoes-baralho-cigano"], a[href^="/tarot-do-amor-gratis"], a[href^="/ask"]').forEach(function (a) {
    var href = a.getAttribute('href');
    var u = new URL(href, location.origin);
    u.searchParams.set('c', c.toLowerCase());
    a.setAttribute('href', u.pathname + u.search);
  });
})();
</script>
${extraScript}
</body>
</html>
`;
}

function footer() {
  return `<p class="note">As cartas são entretenimento e orientação espiritual. Não preveem o futuro e não substituem orientação médica, jurídica ou financeira.</p>
<p class="meta"><a data-home href="/">Abrir o app</a> · <a href="/tarot-gratis">Tarot grátis</a> · <a href="/combinacoes-baralho-cigano">Combinações do Baralho Cigano</a> · <a href="/tarot-do-amor-gratis">Tarot do amor grátis</a> · <a href="/termos.html">Termos</a> · <a href="/privacidade.html">Privacidade</a></p>`;
}

function utmContent(page) {
  return String(page).replace(/^\//, '').replace(/\//g, '-').slice(0, 40);
}

function readingHref({ deck, focus, page }) {
  const q = new URLSearchParams({
    deck,
    utm_source: 'google',
    utm_medium: 'organic',
    utm_content: utmContent(page),
  });
  if (focus) q.set('focus', focus);
  return `/ask?${q.toString()}`;
}

function cta(opts = {}) {
  const deck = opts.deck === 'cigano' ? 'cigano' : 'tarot';
  const page = opts.page || 'significado';
  const href = readingHref({ deck, focus: opts.focus, page });
  const label = opts.label
    || (deck === 'cigano' ? 'Tire uma leitura grátis de Baralho Cigano' : 'Tire uma leitura grátis de Tarot');
  const top = opts.top ? ' cta-top' : '';
  return `<a class="cta${top}" data-cta href="${esc(href)}">${esc(label)}</a>`;
}

function readingLine(deck, page) {
  const cigano = deck === 'cigano';
  const href = readingHref({ deck, page });
  const anchor = cigano ? 'Tire uma leitura grátis de Baralho Cigano' : 'Tire uma leitura grátis de Tarot';
  return `<p class="cta-note">Quer ver como essa carta se encaixa na sua situação? <a data-cta href="${esc(href)}">${anchor}</a> sobre a sua pergunta.</p>
${cta({ deck, page, top: true })}`;
}

function crumbs(deckLabel, deckHref, current) {
  return `<p class="crumb"><a data-home href="/">Início</a> · <a href="${deckHref}">${esc(deckLabel)}</a>${current ? ` · ${esc(current)}` : ''}</p>`;
}

function articleLd({ headline, description, canonical, image }) {
  return {
    '@type': 'Article',
    headline,
    description,
    inLanguage: 'pt-BR',
    mainEntityOfPage: canonical,
    image: `${SITE}${image}`,
    author: { '@type': 'Organization', name: 'Dona Cida', url: SITE },
    publisher: { '@type': 'Organization', name: 'Dona Cida', url: SITE },
    datePublished: CONTENT_DATE,
    dateModified: CONTENT_DATE,
  };
}

function faqLd(faqs) {
  return {
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}

function writePage(rel, html) {
  const file = join(OUT, rel, 'index.html');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

function renderCard(key, index, order) {
  const copy = COPY[key];
  const name = NAMES[key];
  const cigano = key.startsWith('cigano_');
  const deckLabel = cigano ? 'Baralho Cigano' : 'Tarot';
  const deckHref = cigano ? '/significado/cigano' : '/significado/tarot';
  const path = cardPath(key);
  const canonical = `${SITE}${path}`;
  const h1 = cigano
    ? `Carta ${numberOf(key)} do Baralho Cigano: ${name}`
    : `${name} no Tarot: significado`;
  const title = `${h1} | Dona Cida`;
  const description = metaDescription(key);
  const img = imagePath(key);
  const { w, h } = jpegSize(join(ROOT, 'public', img));
  const prev = index > 0 ? order[index - 1] : null;
  const next = index < order.length - 1 ? order[index + 1] : null;
  const alt = cigano ? `Carta ${numberOf(key)}, ${name}, do Baralho Cigano` : `Carta ${name} do Tarot`;

  const combos = cigano
    ? `<h2>Combinações</h2>
<p>Tirou outras cartas junto com essa? Escolha as suas e veja grátis a <a href="/combinacoes-baralho-cigano">interpretação de combinações do Baralho Cigano</a>.</p>
${copy.combos
  .map((combo) => {
    const other = NAMES[combo.key];
    return `<h3><a href="${cardPath(combo.key)}">${esc(name)} e ${esc(other)}</a></h3>
<p>${esc(combo.text)}</p>`;
  })
  .join('\n')}`
    : `<h2>Carta em pé</h2>
<p>${esc(copy.upright)}</p>
<h2>Carta invertida</h2>
<p>${esc(copy.reversed)}</p>`;

  const love = LOVE_KEYS.has(key)
    ? `<p>Se a sua dúvida é sobre um relacionamento, faça sua primeira <a href="/tarot-do-amor-gratis">leitura de tarot do amor grátis</a> com a sua própria pergunta.</p>`
    : '';

  const indexLink = cigano
    ? `<p>Está procurando outra carta pelo número ou pelo nome? Veja <a href="/significado/cigano">todas as 36 cartas do Baralho Cigano</a> com um resumo do significado de cada uma.</p>`
    : `<p>Está procurando outra carta pelo número ou pelo nome? Veja <a href="/significado/tarot">todas as 78 cartas do Tarot</a> com um resumo do significado de cada uma.</p>`;

  const faqs = copy.faqs
    .map((f) => `<h3>${esc(f.q)}</h3>\n<p>${esc(f.a)}</p>`)
    .join('\n');

  const pager = `<nav class="pager" aria-label="Cartas vizinhas">
${prev ? `<a href="${cardPath(prev)}">← ${esc(NAMES[prev])}</a>` : '<span></span>'}
<a href="${deckHref}">Índice</a>
${next ? `<a href="${cardPath(next)}">${esc(NAMES[next])} →</a>` : '<span></span>'}
</nav>`;

  const deck = cigano ? 'cigano' : 'tarot';
  const body = `${crumbs(deckLabel, deckHref, name)}
<h1>${esc(h1)}</h1>
<p class="plain">${esc(PLAIN[key])}</p>
${readingLine(deck, path)}
<figure class="card">
  <img src="${img}" width="${w}" height="${h}" alt="${esc(alt)}">
  <figcaption>${esc(alt)}</figcaption>
</figure>
<p class="lead">${esc(copy.intro)}</p>
<h2>Significado geral</h2>
<p>${esc(copy.geral)}</p>
<h2>No amor</h2>
<p>${esc(copy.amor)}</p>
${love}
<h2>No trabalho</h2>
<p>${esc(copy.trabalho)}</p>
<h2>Conselho</h2>
<p>${esc(copy.conselho)}</p>
${combos}
${indexLink}
<h2>Perguntas frequentes</h2>
${faqs}
${cta({ deck, page: path })}
${pager}
${footer()}`;

  const html = shell({
    title,
    description,
    canonical,
    image: img,
    imageAlt: alt,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        articleLd({ headline: h1, description, canonical, image: img }),
        faqLd(copy.faqs),
      ],
    },
    body,
  });
  writePage(path.replace('/significado/', ''), html);
}

function fold(s) {
  return String(s)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
}

function cardList(items) {
  const list = items
    .map((item) => {
      const resumo = item.plain ? `<span class="resumo">${esc(item.plain)}</span>` : '';
      const hay = fold(`${item.n} ${item.label} ${item.plain || ''}`);
      return `<li data-busca="${esc(hay)}"><a href="${item.href}"><span class="n">${esc(item.n)}</span><span class="txt"><span>${esc(item.label)}</span>${resumo}</span></a></li>`;
    })
    .join('\n');
  return `<ul class="cards">\n${list}\n</ul>`;
}

function searchBox(kind) {
  const label = kind === 'cigano'
    ? 'Buscar carta do Baralho Cigano pelo nome ou pelo número'
    : 'Buscar carta de Tarot pelo nome ou pelo número';
  return `<form class="busca" role="search" method="get" action="">
<label for="busca-carta">${esc(label)}</label>
<input id="busca-carta" name="q" type="search" maxlength="80" autocomplete="off" enterkeyhint="search" placeholder="Ex.: 36, cruz, julgamento">
<p class="hint">A lista completa continua abaixo, mesmo sem JavaScript. Digite o número ou o nome para filtrar.</p>
<p class="hint" id="busca-vazia" hidden>Nenhuma carta com esse nome ou número. Apague a busca para ver a lista inteira.</p>
</form>`;
}

function searchScript() {
  return `<script>
(function () {
  var input = document.getElementById('busca-carta');
  if (!input) return;
  var empty = document.getElementById('busca-vazia');
  function fold(s) {
    return String(s || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().replace(/[^a-z0-9\\s]/g, ' ').replace(/\\s+/g, ' ').trim();
  }
  function apply() {
    var q = fold(input.value).slice(0, 80);
    var items = document.querySelectorAll('ul.cards li');
    var shown = 0;
    items.forEach(function (li) {
      var hay = li.getAttribute('data-busca') || '';
      var tokens = q ? q.split(' ') : [];
      var ok = tokens.every(function (tok) { return hay.indexOf(tok) !== -1; });
      if (q && /^\\d+$/.test(q)) {
        var n = (li.querySelector('.n') || {}).textContent || '';
        ok = n === q || n === String(Number(q));
      }
      li.hidden = !ok;
      if (ok) shown += 1;
    });
    if (empty) empty.hidden = shown !== 0;
  }
  input.addEventListener('input', apply);
  input.form && input.form.addEventListener('submit', function (e) { e.preventDefault(); apply(); });
  var initial = new URLSearchParams(location.search).get('q');
  if (initial) { input.value = initial.slice(0, 80); apply(); }
})();
</script>`;
}

function renderIndex({ rel, h1, title, description, intro, extra, items, sections, crumbsHtml, search, deck }) {
  const canonical = `${SITE}/significado/${rel}`.replace(/\/$/, '');
  const lists = sections
    ? sections
        .map((section) => `<h2>${esc(section.heading)}</h2>\n${section.note ? `<p class="meta">${esc(section.note)}</p>` : ''}\n${cardList(section.items)}`)
        .join('\n')
    : cardList(items);
  const page = rel ? `/significado/${rel}` : '/significado';
  const body = `${crumbsHtml || ''}
<h1>${esc(h1)}</h1>
<p class="lead">${esc(intro)}</p>
${extra || ''}
${search ? searchBox(search) : ''}
${lists}
${cta({ deck: deck || 'tarot', page })}
${footer()}`;
  const html = shell({
    title,
    description,
    canonical,
    image: '/dona-cida.jpg',
    imageAlt: 'Retrato da Dona Cida',
    extraScript: search ? searchScript() : '',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: h1,
      description,
      inLanguage: 'pt-BR',
      url: canonical,
      isPartOf: { '@type': 'WebSite', name: 'Dona Cida', url: SITE },
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: items.length,
        itemListElement: items.map((item, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: item.plain ? `${item.n} ${item.label}: ${item.plain}` : item.label,
          url: `${SITE}${item.href}`,
        })),
      },
    },
    body,
  });
  writePage(rel, html);
}

function orderOf(prefix) {
  return Object.keys(NAMES)
    .filter((k) => k.startsWith(prefix))
    .sort((a, b) => numberOf(a) - numberOf(b));
}


function lowerArticle(name) {
  return name.replace(/^(Os|As|O|A)\s/u, (m) => m.toLowerCase());
}

// One plain template for every card page. The per-card text in scripts/significado/*.mjs
// still feeds the page body, but its auto-written description is no longer used.
function metaDescription(key) {
  const label = key.startsWith('cigano_') ? 'no Baralho Cigano' : 'no tarot';
  return `O que significa ${lowerArticle(NAMES[key])} ${label}: sentido geral, amor, trabalho e conselho… Tire sua carta do dia grátis.`;
}

function renderTarotGratis(cigano, tarot) {
  const h1 = 'Tarot grátis online com a Dona Cida';
  const title = 'Tarot grátis online: carta do dia e primeira pergunta | Dona Cida';
  const description =
    'Tarot grátis online com a Dona Cida: carta do dia sempre de graça e a primeira pergunta de 3 cartas, no Tarot ou no Baralho Cigano.';
  if (description.length > 154) throw new Error(`tarot-gratis description is ${description.length}`);
  if (title.length > 70) throw new Error(`tarot-gratis title is ${title.length}`);
  const canonical = `${SITE}/tarot-gratis`;
  const link = (key) => `<a href="${cardPath(key)}">${esc(NAMES[key])}</a>`;
  const lead =
    'Se você chegou aqui procurando tarot grátis online, senta que a conversa é boa, meu bem. Eu sou a Dona Cida, cartomante desde 1983. No app eu tiro uma carta do dia para você, todos os dias, sem cobrar nada. E a sua primeira pergunta também é de graça: uma leitura de três cartas, no Tarot ou no Baralho Cigano, do jeito que fizer mais sentido para você hoje. As cartas saem ao acaso e o texto é escrito por inteligência artificial, na minha voz. Serve para pensar e para se distrair. Não serve para sentenciar a sua vida.';
  const free = [
    'A carta do dia é a primeira parte. É uma carta só, tirada para você, que você vira na tela e lê com calma. Ela fica aberta o dia inteiro, vai para o seu caderno de cartas e amanhã tem outra. A carta do dia continua grátis, sempre, mesmo depois que você usar a sua pergunta.',
    'A segunda parte é a primeira pergunta. Você escreve o que está pesando e escolhe o baralho. No Tarot, de 78 cartas, a leitura mostra Passado, Presente e Futuro. No Baralho Cigano, de 36 cartas, mostra Situação, Caminho e Resultado. Cada baralho conta de um jeito: o Tarot é mais simbólico e longo, o Cigano é curto e direto. Na pergunta grátis você usa um baralho só.',
    'Quando a pergunta grátis acaba, o que vem depois é pago, e o preço aparece no app antes de você decidir qualquer coisa. Eu não escondo isso. Quem volta nos primeiros dias ainda pode ganhar presentes, como mais uma pergunta ou uma leitura especial, e convidar uma amiga também rende bônus. Mas a carta do dia, essa, eu não cobro.',
  ];
  const steps = [
    'Toque no botão vermelho e abra a Dona Cida no navegador. Não precisa baixar nada em loja de aplicativos. Se quiser, dá para guardar na tela inicial do celular, como um app.',
    'Responda as perguntinhas do começo: seu primeiro nome, seu aniversário, para eu saber o seu signo, e o que mais importa agora, amor, trabalho, família ou você mesma.',
    'Vire a carta do dia e leia a mensagem com calma.',
    'Faça a sua primeira pergunta e escolha entre Tarot e Baralho Cigano. Em poucos instantes saem as três cartas, com a leitura.',
  ];
  const ask = [
    'Pergunta boa não pede sentença, pede imagem. “Ele vai me ligar na sexta?” fecha a porta. “O que eu preciso enxergar nessa relação?” deixa a porta aberta. “Vou ser promovida este mês?” pede uma data que eu não tenho. “O que está me atrapalhando nesse trabalho?” dá para olhar na mesa. Fale de você, não da cabeça dos outros. A carta não lê o pensamento de ninguém.',
    'Escreva do jeito que você fala, com a palavra de todo dia. Uma frase clara basta. Se a pergunta só aceita sim ou não, abra: o que eu temo, o que eu quero entender, que decisão eu estou empurrando. E não peça para a carta tirar de você a responsabilidade. Leitura grátis é um espelho. O passo quem dá é você.',
    'Eu não leio número de loteria, não digo se alguém vai adoecer, engravidar ou morrer, e não substituo médico, advogado nem quem cuida do seu dinheiro. Se a dor estiver grande demais, procure ajuda de verdade. No Brasil, o CVV atende de graça, 24 horas, pelo telefone 188.',
  ];
  const faqs = [
    ['O tarot grátis prevê o futuro?', 'Não. As cartas saem ao acaso e o texto é para refletir, não é uma sentença. Se alguém lhe vende certeza, esse alguém não sou eu.'],
    ['O que é grátis de verdade?', 'A carta do dia, todos os dias, e a sua primeira pergunta, com leitura de três cartas no Tarot ou no Baralho Cigano. O que vier depois é pago, e o preço aparece no app antes de você pagar.'],
    ['Preciso pagar para ver a carta do dia?', 'Não. A carta do dia é grátis, sempre. Ela não acaba quando você usa a pergunta grátis.'],
    ['Qual a diferença entre o Tarot e o Baralho Cigano?', 'O Tarot tem 78 cartas e é mais simbólico, com carta em pé e invertida. O Baralho Cigano tem 36 cartas e é mais direto e concreto, bom para perguntas do dia a dia. Os dois estão no app.'],
    ['Quem pode usar?', 'Só maiores de 18 anos. A Dona Cida é uma personagem, os textos são escritos por inteligência artificial e servem de entretenimento e conversa, nunca no lugar de orientação médica, jurídica ou financeira.'],
  ];
  const prose = [lead, ...free, ...steps, ...ask, ...faqs.flat()].join(' ');
  const words = prose
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
  if (words < 550 || words > 950) throw new Error(`tarot-gratis body has ${words} words`);

  const body = `<p class="crumb"><a data-home href="/">Início</a> · Tarot grátis</p>
<h1>${esc(h1)}</h1>
<p class="lead">${esc(lead)}</p>
${cta({ deck: 'tarot', page: '/tarot-gratis', label: 'Tire sua carta do dia grátis' })}
<h2>O que é grátis de verdade</h2>
${free.map((p) => `<p>${esc(p)}</p>`).join('\n')}
<h2>Como funciona, passo a passo</h2>
<ol>
${steps.map((p) => `<li>${esc(p)}</li>`).join('\n')}
</ol>
<h2>Como fazer uma boa pergunta</h2>
${ask.map((p) => `<p>${esc(p)}</p>`).join('\n')}
<h2>Leia as cartas antes de tirar</h2>
<p>Antes de tirar, dá para aprender o idioma da mesa. Isso não substitui a sua leitura, mas ajuda a entender o que cada carta quer dizer. A Morte, por exemplo, não anuncia que alguém vai morrer. Fala de ciclo que se fecha. Abra o <a href="/significado/tarot">Tarot, com as 78 cartas</a>, o <a href="/significado/cigano">Baralho Cigano, com as 36 cartas</a> ou a lista completa de <a href="/significado">significado das cartas</a>.</p>
<p>Para começar, veja ${link('major_00')}, ${link('major_06')}, ${link('major_13')}, ${link('major_19')}, ${link('cigano_01')}, ${link('cigano_24')} e ${link('cigano_33')}.</p>
<h2>Perguntas frequentes</h2>
${faqs.map(([q, a]) => `<h3>${esc(q)}</h3>\n<p>${esc(a)}</p>`).join('\n')}
${cta({ deck: 'tarot', page: '/tarot-gratis', label: 'Tire sua carta do dia grátis com a Dona Cida' })}
${footer()}`;

  const html = shell({
    title,
    description,
    canonical,
    image: '/dona-cida.jpg',
    imageAlt: 'Retrato da Dona Cida',
    ogType: 'website',
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          name: h1,
          description,
          inLanguage: 'pt-BR',
          url: canonical,
          isPartOf: { '@type': 'WebSite', name: 'Dona Cida', url: SITE },
        },
        faqLd(faqs.map(([q, a]) => ({ q, a }))),
      ],
    },
    body,
  });
  writePage('../tarot-gratis', html);
  console.log(`tarot-gratis words ${words}, description ${description.length} chars, title ${title.length}`);
}

function renderCombinacoes(cigano) {
  const h1 = 'Combinações do Baralho Cigano';
  const title = 'Combinações do Baralho Cigano: duas ou três cartas | Dona Cida';
  const description =
    'Escolha duas ou três cartas do Baralho Cigano e leia grátis o significado da combinação, sem cadastro. Depois tire uma leitura sobre a sua pergunta.';
  if (description.length < 90 || description.length > 160) throw new Error(`combinacoes description ${description.length}`);
  const canonical = `${SITE}/combinacoes-baralho-cigano`;
  const faqs = [
    {
      q: 'A combinação das cartas prevê o futuro?',
      a: 'Não. O texto junta o sentido conhecido de cada carta para você pensar a mesa. Não é sentença, não marca data e não substitui a sua decisão.',
    },
    {
      q: 'Preciso me cadastrar para ver a combinação?',
      a: 'Não. Você escolhe as cartas nesta página e lê o significado na hora, de graça. A leitura pessoal sobre a sua pergunta é outro passo, no app, e a primeira também é grátis.',
    },
    {
      q: 'Posso repetir a mesma carta?',
      a: 'No baralho de verdade a carta não se repete. Se você marcar a mesma duas vezes, eu aviso e leio o tema em dobro, para a página não travar.',
    },
    {
      q: 'E se eu escolher só uma carta?',
      a: 'A combinação começa com duas. Com uma só, a página pede a segunda. O significado de cada carta continua nas páginas do Baralho Cigano.',
    },
  ];
  const cards = {};
  for (const key of cigano) {
    const copy = COPY[key];
    cards[key] = {
      key,
      n: numberOf(key),
      name: NAMES[key],
      href: cardPath(key),
      plain: PLAIN[key],
      geral: copy.geral,
      amor: copy.amor,
      trabalho: copy.trabalho,
      conselho: copy.conselho,
      combos: copy.combos,
    };
  }
  const payload = JSON.stringify(cards).replace(/</g, '\\u003c');
  const options = cigano
    .map((key) => `<option value="${key}">${numberOf(key)} — ${esc(NAMES[key])}</option>`)
    .join('\n');
  const list = cigano
    .map((key) => `<li><a href="${cardPath(key)}"><span class="n">${numberOf(key)}</span><span class="txt"><span>${esc(NAMES[key])}</span><span class="resumo">${esc(PLAIN[key])}</span></span></a></li>`)
    .join('\n');
  const sample = interpretCombination(cards, ['cigano_24', 'cigano_25']);
  const body = `<p class="crumb"><a data-home href="/">Início</a> · <a href="/significado/cigano">Baralho Cigano</a> · Combinações</p>
<h1>${esc(h1)}</h1>
<p class="lead">No Baralho Cigano a carta quase nunca fala sozinha. O Cavaleiro ao lado da Carta é recado escrito. O Coração ao lado do Anel é sentimento que quer forma. Nesta página você escolhe duas cartas, e se quiser uma terceira, e lê na hora um significado da combinação, de graça, sem cadastro. O texto é montado a partir do sentido de cada carta. Serve para estudar a mesa. Não serve para sentenciar a sua vida.</p>
<p>Escolha duas cartas, e se quiser uma terceira. Precisa de pelo menos duas. Se escolher a mesma carta duas vezes, eu aviso e leio o tema em dobro. Se escolher só uma, peço a segunda. Quando a leitura da combinação aparecer, e a dúvida for sobre a sua própria pergunta, o botão vermelho abre uma leitura pessoal grátis de Baralho Cigano.</p>
<h2>Escolha as cartas</h2>
<p class="meta">As 36 cartas estão nas listas, com o número. A terceira é opcional.</p>
<form id="mesa-form" class="escolhe">
<label for="carta-1">Primeira carta</label>
<select id="carta-1" name="c1"><option value="">Escolha a primeira carta</option>
${options}
</select>
<label for="carta-2">Segunda carta</label>
<select id="carta-2" name="c2"><option value="">Escolha a segunda carta</option>
${options}
</select>
<label for="carta-3">Terceira carta, se tiver</label>
<select id="carta-3" name="c3"><option value="">Nenhuma terceira carta</option>
${options}
</select>
<div class="acoes">
<button type="submit" id="ler">Ver o significado da combinação</button>
<button type="button" class="sec" id="limpar">Limpar a mesa</button>
</div>
</form>
<noscript><p>Para ler a combinação nesta página, ative o JavaScript. A lista das 36 cartas, com o significado de cada uma, continua abaixo.</p></noscript>
<div id="leitura" hidden></div>
<p class="aviso" id="aviso" hidden></p>
<div id="leitura-cta" hidden>
${cta({ deck: 'cigano', page: '/combinacoes-baralho-cigano', label: 'Tire uma leitura grátis de Baralho Cigano sobre a sua pergunta' })}
</div>
<h2>Como eu leio duas cartas juntas</h2>
<p>Primeiro eu digo o que cada carta é, em uma linha. Depois, se essa dupla já tem um texto conhecido na minha mesa, eu uso esse texto. Se não tem, eu junto o sentido geral das duas e olho o amor e o trabalho. A terceira carta, quando entra, muda o tom: não apaga as outras, só mostra o jeito como o assunto anda.</p>
<p>Um exemplo clássico: ${esc(sample.title)}. ${esc(sample.paragraphs[0])}</p>
<p>Para estudar carta por carta, abra <a href="/significado/cigano">todas as 36 cartas do Baralho Cigano</a>.</p>
<h2>As 36 cartas, com o número</h2>
<ul class="cards">
${list}
</ul>
<h2>Perguntas frequentes</h2>
${faqs.map((f) => `<h3>${esc(f.q)}</h3>\n<p>${esc(f.a)}</p>`).join('\n')}
${cta({ deck: 'cigano', page: '/combinacoes-baralho-cigano', label: 'Tire uma leitura grátis de Baralho Cigano' })}
${footer()}`;

  const extraScript = `<script type="application/json" id="cartas-dados">${payload}</script>
<script>
(function () {
  var dataEl = document.getElementById('cartas-dados');
  if (!dataEl) return;
  var CARDS = JSON.parse(dataEl.textContent);
  var aviso = document.getElementById('aviso');
  var leitura = document.getElementById('leitura');
  function showAviso(text) {
    aviso.hidden = !text;
    aviso.textContent = text || '';
  }
  function firstSentence(text) {
    var s = String(text || '').trim();
    var m = s.match(/^.*?[.!?](?=\\s|$)/);
    return (m ? m[0] : s).trim();
  }
  function lower(line) {
    var text = String(line || '').trim();
    return text ? text.charAt(0).toLowerCase() + text.slice(1) : '';
  }
  function lookup(a, b) {
    var left = CARDS[a], right = CARDS[b];
    if (!left || !right) return '';
    var direct = (left.combos || []).filter(function (c) { return c.key === b; })[0];
    if (direct && direct.text) return direct.text;
    var reverse = (right.combos || []).filter(function (c) { return c.key === a; })[0];
    return reverse && reverse.text ? reverse.text : '';
  }
  function interpret(keys) {
    if (keys.length < 2) return { ok: false, title: 'Faltam cartas', paragraphs: ['Escolha pelo menos duas cartas. Uma sozinha já tem página própria; a combinação começa quando a segunda entra na mesa.'] };
    if (keys.length > 3) return { ok: false, title: 'Cartas demais', paragraphs: ['Nesta página eu leio duas cartas, e no máximo três.'] };
    var unique = [];
    keys.forEach(function (k) { if (unique.indexOf(k) === -1) unique.push(k); });
    if (unique.length === 1) {
      var card = CARDS[unique[0]];
      return { ok: true, title: card.name + ' em dobro', paragraphs: [
        'Você escolheu ' + card.name + ' duas vezes. No baralho de verdade a carta não se repete. Aqui eu leio o tema em dobro: ' + card.plain,
        firstSentence(card.geral),
        'No amor: ' + firstSentence(card.amor),
        'Conselho: ' + card.conselho
      ] };
    }
    var chosen = unique.map(function (k) { return CARDS[k]; });
    var a = chosen[0], b = chosen[1], c = chosen[2];
    var paragraphs = [];
    paragraphs.push(a.name + ' fala de ' + lower(a.plain) + ' ' + b.name + ' fala de ' + lower(b.plain));
    var written = lookup(a.key, b.key);
    if (written) paragraphs.push(written);
    else paragraphs.push('Juntas, ' + a.name + ' e ' + b.name + ' pedem para você ler um assunto à luz do outro. ' + firstSentence(a.geral) + ' ' + firstSentence(b.geral));
    paragraphs.push(a.name + ', no amor: ' + firstSentence(a.amor));
    paragraphs.push(b.name + ', no amor: ' + firstSentence(b.amor));
    paragraphs.push(a.name + ', no trabalho: ' + firstSentence(a.trabalho));
    paragraphs.push(b.name + ', no trabalho: ' + firstSentence(b.trabalho));
    if (c) {
      paragraphs.push('A terceira carta, ' + c.name + ', entra como o tom da mesa: ' + c.plain);
      var extra = lookup(a.key, c.key) || lookup(b.key, c.key);
      paragraphs.push(extra || (c.name + ' não apaga as duas primeiras. Ela mostra o jeito como o assunto anda: ' + firstSentence(c.geral)));
      paragraphs.push('Conselho da mesa: ' + a.conselho + ' ' + c.conselho);
    } else {
      paragraphs.push('Conselho da mesa: ' + a.conselho + ' ' + b.conselho);
    }
    return { ok: true, title: c ? a.name + ', ' + b.name + ' e ' + c.name : a.name + ' e ' + b.name, paragraphs: paragraphs };
  }
  function currentPick() {
    return ['carta-1', 'carta-2', 'carta-3'].map(function (id) { return document.getElementById(id).value; }).filter(Boolean);
  }
  document.getElementById('limpar').addEventListener('click', function () {
    document.getElementById('carta-1').value = '';
    document.getElementById('carta-2').value = '';
    document.getElementById('carta-3').value = '';
    leitura.hidden = true;
    leitura.innerHTML = '';
    var ctaBox = document.getElementById('leitura-cta');
    if (ctaBox) ctaBox.hidden = true;
    showAviso('');
  });
  document.getElementById('mesa-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var picked = currentPick();
    var uniqueCount = picked.filter(function (key, i) { return picked.indexOf(key) === i; }).length;
    var ctaBox = document.getElementById('leitura-cta');
    if (ctaBox) ctaBox.hidden = true;
    if (picked.length === 0) {
      leitura.hidden = true;
      showAviso('Escolha pelo menos duas cartas para eu ler a combinação.');
      return;
    }
    if (picked.length === 1) {
      var only = interpret(picked);
      leitura.hidden = false;
      leitura.innerHTML = '<h2></h2>';
      leitura.querySelector('h2').textContent = only.title;
      only.paragraphs.forEach(function (p) {
        var node = document.createElement('p');
        node.textContent = p;
        leitura.appendChild(node);
      });
      showAviso('Falta a segunda carta.');
      return;
    }
    var result = interpret(picked);
    leitura.hidden = false;
    leitura.innerHTML = '<h2></h2>';
    leitura.querySelector('h2').textContent = result.title;
    result.paragraphs.forEach(function (p) {
      var node = document.createElement('p');
      node.textContent = p;
      leitura.appendChild(node);
    });
    if (picked.length !== uniqueCount && uniqueCount > 1) {
      showAviso('Você repetiu uma carta. No baralho de verdade ela não sai duas vezes. Eu li as cartas distintas.');
    } else {
      showAviso(result.ok ? '' : result.paragraphs[0]);
    }
    if (ctaBox && result.ok) ctaBox.hidden = false;
    leitura.scrollIntoView({ block: 'start' });
  });
})();
</script>`;

  const html = shell({
    title,
    description,
    canonical,
    image: '/dona-cida.jpg',
    imageAlt: 'Retrato da Dona Cida',
    ogType: 'website',
    extraScript,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          name: h1,
          description,
          inLanguage: 'pt-BR',
          url: canonical,
          isPartOf: { '@type': 'WebSite', name: 'Dona Cida', url: SITE },
        },
        faqLd(faqs),
      ],
    },
    body,
  });
  writePage('../combinacoes-baralho-cigano', html);
}

function renderTarotAmor() {
  const h1 = 'Tarot do amor grátis';
  const title = 'Tarot do amor grátis: primeira pergunta com a Dona Cida';
  const description =
    'Tarot do amor grátis com a Dona Cida: faça a primeira pergunta de três cartas sobre o seu relacionamento, com as suas próprias palavras.';
  if (description.length < 90 || description.length > 160) throw new Error(`amor description ${description.length}`);
  if (title.length > 70) throw new Error(`amor title ${title.length}`);
  const canonical = `${SITE}/tarot-do-amor-gratis`;
  const faqs = [
    {
      q: 'O tarot do amor diz se a pessoa volta?',
      a: 'Não. A leitura fala do que está em jogo no sentimento, na conversa e na sua posição. Volta, fica ou sai depende da vida real, não de uma carta sozinha.',
    },
    {
      q: 'A primeira pergunta de amor é grátis?',
      a: 'Sim. A primeira pergunta, com três cartas, é grátis. Você escreve a sua dúvida de relacionamento. O que vier depois é pago, e o preço aparece no app antes de qualquer cobrança.',
    },
    {
      q: 'Preciso estar num relacionamento para perguntar?',
      a: 'Não. Dá para perguntar sobre alguém que você está conhecendo, sobre um afastamento, ou sobre o seu próprio jeito de amar. Fale de você, não da cabeça da outra pessoa.',
    },
    {
      q: 'Quem pode usar?',
      a: 'Só maiores de 18 anos. A Dona Cida é uma personagem, os textos são escritos por inteligência artificial e servem de conversa, nunca no lugar de orientação médica, jurídica ou financeira.',
    },
  ];
  const href = readingHref({ deck: 'tarot', focus: 'love', page: '/tarot-do-amor-gratis' });
  const body = `<p class="crumb"><a data-home href="/">Início</a> · Tarot do amor grátis</p>
<h1>${esc(h1)}</h1>
<p class="lead">Se a dúvida é de amor, senta. Eu sou a Dona Cida. Nesta página você vai direto à primeira pergunta grátis, com três cartas de Tarot, e escreve o que está pesando no relacionamento com as suas palavras. Não precisa inventar frase bonita. Precisa ser a sua pergunta.</p>
<p>O Tarot do amor não é para arrancar um sim ou um não da boca da outra pessoa. É para olhar o que você sente, o que está confuso e o próximo passo que cabe a você. As cartas saem ao acaso. O texto é escrito por inteligência artificial, na minha voz. Serve para pensar. Não serve para sentenciar ninguém.</p>
<a class="cta cta-top" data-cta href="${esc(href)}">Fazer minha primeira leitura de tarot do amor grátis</a>
<h2>Como fazer a pergunta</h2>
<p>Pergunta boa abre a conversa. “Ele vai me ligar hoje?” fecha a porta. “O que eu preciso enxergar nessa relação?” deixa espaço para a mesa. Fale de você. A carta não lê o pensamento de ninguém.</p>
<p>Se ainda não fez a primeira leitura, o app pede algumas coisas simples: nome, aniversário e o que mais importa agora. No amor, eu já deixo esse tema marcado. Depois você escreve a pergunta e vira as três cartas.</p>
<p>A carta do dia continua grátis, sempre. A primeira pergunta também. Quando essa pergunta acaba, o que vem depois é pago, e o preço aparece antes de você decidir.</p>
<h2>Cartas que muita gente busca no amor</h2>
<ul class="plain">
<li><a href="/significado/cigano/24-coracao">O Coração, carta 24 do Baralho Cigano</a></li>
<li><a href="/significado/cigano/20-jardim">O Jardim, carta 20 do Baralho Cigano</a></li>
<li><a href="/significado/cigano/28-cigano">O Cigano, carta 28 do Baralho Cigano</a></li>
<li><a href="/significado/tarot/as-de-espadas">Ás de Espadas no Tarot</a></li>
<li><a href="/significado/tarot/tres-de-ouros">Três de Ouros no Tarot</a></li>
<li><a href="/significado/tarot/os-enamorados">Os Enamorados no Tarot</a></li>
</ul>
<h2>Perguntas frequentes</h2>
${faqs.map((f) => `<h3>${esc(f.q)}</h3>\n<p>${esc(f.a)}</p>`).join('\n')}
<a class="cta" data-cta href="${esc(href)}">Fazer minha primeira leitura de tarot do amor grátis</a>
${footer()}`;

  const html = shell({
    title,
    description,
    canonical,
    image: '/dona-cida.jpg',
    imageAlt: 'Retrato da Dona Cida',
    ogType: 'website',
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          name: h1,
          description,
          inLanguage: 'pt-BR',
          url: canonical,
          isPartOf: { '@type': 'WebSite', name: 'Dona Cida', url: SITE },
        },
        faqLd(faqs),
      ],
    },
    body,
  });
  writePage('../tarot-do-amor-gratis', html);
}

function main() {
  const cigano = orderOf('cigano_');
  const tarot = [...orderOf('major_'), ...orderOf('wands_'), ...orderOf('cups_'), ...orderOf('swords_'), ...orderOf('pentacles_')];
  if (cigano.length !== 36) throw new Error(`cigano deck is ${cigano.length}`);
  if (tarot.length !== 78) throw new Error(`tarot deck is ${tarot.length}`);
  validate([...cigano, ...tarot]);

  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });

  cigano.forEach((key, i) => renderCard(key, i, cigano));
  tarot.forEach((key, i) => renderCard(key, i, tarot));

  const ciganoItems = cigano.map((key) => ({
    href: cardPath(key),
    n: String(numberOf(key)),
    label: NAMES[key],
    plain: PLAIN[key],
  }));
  const tarotItems = tarot.map((key) => {
    const [suit, num] = key.split('_');
    const n = suit === 'major' ? String(Number(num)) : String(Number(num));
    return { href: cardPath(key), n, label: NAMES[key], group: suit, plain: PLAIN[key] };
  });

  renderIndex({
    rel: 'cigano',
    h1: 'Significado das 36 cartas do Baralho Cigano',
    title: 'Baralho Cigano: significado das 36 cartas | Dona Cida',
    description: 'Significado das 36 cartas do Baralho Cigano, carta por carta: amor, trabalho, conselho e combinações, no tom da Dona Cida.',
    intro: 'O Baralho Cigano que eu uso tem 36 cartas, as mesmas do Lenormand: símbolos curtos, quase de conversa. Cavaleiro é notícia, Casa é teto, Foice é corte. Sozinha, cada carta já diz uma coisa. Do lado de outra, ela muda de tom. Nestas páginas eu deixo o jeito que leio cada uma no amor, no trabalho e no conselho, com algumas combinações que aparecem muito na mesa. É conversa espiritual e entretenimento, não sentença.',
    crumbsHtml: `<p class="crumb"><a data-home href="/">Início</a> · <a href="/significado">Significados</a> · Baralho Cigano</p>`,
    extra: `<p>Se você veio pelo Tarot, o outro baralho está em <a href="/significado/tarot">significado das cartas de Tarot</a>. Se tirou duas ou três cartas juntas, abra a <a href="/combinacoes-baralho-cigano">interpretação de combinações do Baralho Cigano</a>.</p>`,
    items: ciganoItems,
    search: 'cigano',
    deck: 'cigano',
  });

  renderIndex({
    rel: 'tarot',
    h1: 'Significado das 78 cartas de Tarot',
    title: 'Tarot: significado das 78 cartas | Dona Cida',
    description: 'Significado das 78 cartas de Tarot, arcanos maiores e menores, em pé e invertidas, no amor, no trabalho e no conselho da Dona Cida.',
    intro: 'O Tarot desta casa tem 78 cartas: 22 arcanos maiores e 56 menores, divididos em Paus, Copas, Espadas e Ouros. A carta em pé mostra a força que está chegando. A invertida mostra onde essa força trava, exagera ou pede outro ângulo. Não leio invertida como maldição. Leio como o mesmo símbolo, visto de lado. Abaixo estão todas, na ordem em que saem do maço.',
    crumbsHtml: `<p class="crumb"><a data-home href="/">Início</a> · <a href="/significado">Significados</a> · Tarot</p>`,
    extra: `<p>O outro baralho da casa, mais direto, está em <a href="/significado/cigano">significado do Baralho Cigano</a>. Se a dúvida é de relacionamento, há também o <a href="/tarot-do-amor-gratis">tarot do amor grátis</a>.</p>`,
    items: tarotItems,
    search: 'tarot',
    deck: 'tarot',
    sections: [
      { heading: 'Arcanos maiores', note: 'Do Louco ao Mundo, os 22 grandes temas.', items: tarotItems.filter((item) => item.group === 'major') },
      { heading: 'Paus', note: 'Fogo, vontade, desejo e o que você começa.', items: tarotItems.filter((item) => item.group === 'wands') },
      { heading: 'Copas', note: 'Água, afeto, intimidade e o que o coração guarda.', items: tarotItems.filter((item) => item.group === 'cups') },
      { heading: 'Espadas', note: 'Ar, pensamento, conversa difícil e verdade.', items: tarotItems.filter((item) => item.group === 'swords') },
      { heading: 'Ouros', note: 'Terra, trabalho, corpo e o que se constrói devagar.', items: tarotItems.filter((item) => item.group === 'pentacles') },
    ],
  });

  // Split the tarot index visually: the single list is enough for crawlers.
  // A second heading before the minors would require splitting the <ul>. Leave one list.

  renderIndex({
    rel: '',
    h1: 'Significado das cartas',
    title: 'Significado das cartas de Tarot e Baralho Cigano | Dona Cida',
    description: 'Significados de Tarot e Baralho Cigano escritos pela Dona Cida: 78 cartas de Tarot e 36 do Cigano, em português, para ler no celular.',
    intro: 'Aqui estão as cartas que eu abro na mesa, uma página para cada uma. O Baralho Cigano é curto e concreto. O Tarot é mais longo, com carta em pé e carta invertida. Escolha o baralho ou desça a lista. Quando quiser que eu tire as cartas para a sua pergunta, o app está no botão vermelho.',
    crumbsHtml: `<p class="crumb"><a data-home href="/">Início</a> · Significados</p>`,
    extra: `<ul class="plain">
<li><a href="/tarot-gratis">Tarot grátis: carta do dia e primeira pergunta</a></li>
<li><a href="/tarot-do-amor-gratis">Tarot do amor grátis</a></li>
<li><a href="/combinacoes-baralho-cigano">Combinações do Baralho Cigano</a></li>
<li><a href="/significado/cigano">Baralho Cigano, 36 cartas</a></li>
<li><a href="/significado/tarot">Tarot, 78 cartas</a></li>
</ul>
<h2>Todas as cartas</h2>`,
    items: [
      ...ciganoItems.map((item) => ({ ...item, label: `${item.label} (Cigano)` })),
      ...tarotItems.map((item) => ({ ...item, n: item.n, label: `${item.label} (Tarot)` })),
    ],
    deck: 'tarot',
  });

  renderTarotGratis(cigano, tarot);
  renderCombinacoes(cigano);
  renderTarotAmor();

  const urls = [
    ['https://donacida.app/', '2026-12-24'],
    ['https://donacida.app/termos.html', '2026-12-24'],
    ['https://donacida.app/privacidade.html', '2026-12-24'],
    ['https://donacida.app/criadores.html', '2026-12-24'],
    ['https://donacida.app/termos-criadores.html', '2026-12-24'],
    [`${SITE}/tarot-gratis`, '2026-12-10'],
    [`${SITE}/combinacoes-baralho-cigano`, CONTENT_DATE],
    [`${SITE}/tarot-do-amor-gratis`, CONTENT_DATE],
    [`${SITE}/significado`, CONTENT_DATE],
    [`${SITE}/significado/cigano`, CONTENT_DATE],
    [`${SITE}/significado/tarot`, CONTENT_DATE],
    ...cigano.map((key) => [`${SITE}${cardPath(key)}`, CONTENT_DATE]),
    ...tarot.map((key) => [`${SITE}${cardPath(key)}`, CONTENT_DATE]),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    ([loc, lastmod]) => `  <url>
    <loc>${loc}</loc>
    <lastmod>${lastmod}</lastmod>
  </url>`,
  )
  .join('\n')}
</urlset>
`;
  writeFileSync(join(ROOT, 'public', 'sitemap.xml'), xml);

  const pages = cigano.length + tarot.length + 3;
  console.log(`wrote ${pages} significado pages (${cigano.length} cigano, ${tarot.length} tarot, 3 indexes)`);
  console.log('wrote /combinacoes-baralho-cigano and /tarot-do-amor-gratis');
  console.log(`sitemap urls: ${urls.length}`);
  console.log('sample', cardPath('cigano_01'), cardPath('major_00'));
}

main();
