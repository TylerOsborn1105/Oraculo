/**
 * Builds static Baraja Gitana and Tarot meaning pages for Doña Lupe (es-MX)
 * from scripts/significados/*.mjs into markets/es-MX/static/significados/,
 * and refreshes markets/es-MX/static/sitemap.xml.
 *
 * Does not write public/ or anything the Brazil build serves.
 * Run: node scripts/gen-significados.mjs
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GITANA } from './significados/gitana.mjs';
import { TAROT } from './significados/tarot.mjs';
import { PLAIN } from './significados/plain.mjs';
import { interpretCombination } from './significados/combinar.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = join(ROOT, 'markets/es-MX/static');
const OUT = join(STATIC, 'significados');
const SITE = 'https://donalupe.app';
const CONTENT_DATE = '2026-12-29';
const LOVE_KEYS = new Set(['cigano_24', 'cigano_20', 'cigano_28', 'swords_01', 'pentacles_03', 'major_06']);

const COPY = Object.fromEntries([...GITANA, ...TAROT].map((c) => [c.key, c]));

function loadNames() {
  const src = readFileSync(join(ROOT, 'src/markets/es-MX/deckNames.ts'), 'utf8');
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
  return key.startsWith('cigano_') ? 'baraja-gitana' : 'tarot';
}

function numberOf(key) {
  return Number(key.split('_')[1]);
}

function cardSlug(key) {
  const name = NAMES[key];
  if (!name) throw new Error(`missing es-MX name for ${key}`);
  return slugify(name);
}

function cardPath(key) {
  return `/significados/${deckOf(key)}/${cardSlug(key)}`;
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
  return String(s || '')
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
  const parts = [copy.intro, copy.geral, copy.amor, copy.trabajo, copy.consejo];
  if (copy.upright) parts.push(copy.upright, copy.reversed);
  if (copy.combos) parts.push(...copy.combos.map((c) => c.text));
  parts.push(...copy.faqs.flatMap((f) => [f.q, f.a]));
  return parts.join('\n');
}

function bareName(name) {
  return name.replace(/^(?:Los|Las|El|La)\s+/u, '');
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
  const titles = new Map();
  for (const key of order) {
    const c = COPY[key];
    const name = NAMES[key];
    const gitana = key.startsWith('cigano_');
    const need = [
      ['intro', 28],
      ['geral', 55],
      ['amor', 40],
      ['trabajo', 40],
      ['consejo', 22],
    ];
    for (const [field, min] of need) {
      const n = wordCount(c[field] || '');
      if (n < min) errors.push(`${key} ${field} has ${n} words (min ${min})`);
    }
    if (gitana) {
      if (!c.combos || c.combos.length < 3) errors.push(`${key} needs at least 3 combinations`);
      const seen = new Set();
      for (const combo of c.combos || []) {
        if (!NAMES[combo.key]) errors.push(`${key} combo points at unknown ${combo.key}`);
        if (combo.key === key) errors.push(`${key} combo points at itself`);
        if (!combo.key.startsWith('cigano_')) errors.push(`${key} combo ${combo.key} is not gitana`);
        if (seen.has(combo.key)) errors.push(`${key} repeated combo ${combo.key}`);
        seen.add(combo.key);
        if (wordCount(combo.text) < 22) errors.push(`${key} combo ${combo.key} is thin (${wordCount(combo.text)} words)`);
      }
      if (c.upright || c.reversed) errors.push(`${key} should not use upright/reversed`);
    } else {
      if (wordCount(c.upright || '') < 40) errors.push(`${key} upright is thin`);
      if (wordCount(c.reversed || '') < 40) errors.push(`${key} reversed is thin`);
      if (c.combos) errors.push(`${key} tarot page should not use gitana combinations`);
    }
    if (!c.faqs || c.faqs.length < 2 || c.faqs.length > 3) errors.push(`${key} needs 2 or 3 faqs`);
    for (const f of c.faqs || []) {
      if (wordCount(f.q) < 4) errors.push(`${key} faq question too short`);
      if (wordCount(f.a) < 24) errors.push(`${key} faq answer thin (${wordCount(f.a)})`);
    }
    const desc = (c.description || '').trim();
    if (desc.length < 100 || desc.length > 175) errors.push(`${key} description length ${desc.length}`);
    if (!desc.toLowerCase().includes('significado')) errors.push(`${key} description missing "significado"`);
    if (!desc.toLowerCase().includes(name.toLowerCase())) errors.push(`${key} description missing card name`);
    if (descriptions.has(desc)) errors.push(`duplicate description ${key} and ${descriptions.get(desc)}`);
    descriptions.set(desc, key);
    const h1 = cardHeading(key, name, gitana);
    const title = `${h1} | Doña Lupe`;
    if (titles.has(title)) errors.push(`duplicate title ${key}`);
    titles.set(title, key);
    const plain = PLAIN[key] || '';
    if (plain.length < 28 || plain.length > 110) errors.push(`${key} plain length ${plain.length}`);
    if (!/[.!?]$/.test(plain)) errors.push(`${key} plain must end with punctuation`);
    const blob = bodyText(c).toLowerCase();
    if (/\blorem\b|\bplaceholder\b|\btbd\b|\bxxx\b/.test(blob)) errors.push(`${key} looks unfinished`);
    for (const banned of [
      'garantizado',
      'garantizamos',
      'te vas a hacer rico',
      'vas a enriquecer',
      'cura segura',
      'curación segura',
      'diagnóstico',
      'diagnostico',
      'te va a llegar dinero',
      'dinero seguro',
      'vosotros',
      'vosotras',
    ]) {
      if (blob.includes(banned) || desc.toLowerCase().includes(banned)) errors.push(`${key} contains banned phrase "${banned}"`);
    }
    if (/\bcoger\b/u.test(blob)) errors.push(`${key} uses coger`);
    const named = `${c.intro} ${c.geral}`.toLowerCase();
    const token = bareName(name).split(' ')[0].toLowerCase();
    if (!named.includes(name.toLowerCase()) && !named.includes(token)) {
      errors.push(`${key} never names ${name}`);
    }
  }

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

  for (const key of Object.keys(PLAIN)) {
    if (!COPY[key]) errors.push(`plain for unknown key ${key}`);
  }
  if (Object.keys(PLAIN).length !== 114) errors.push(`expected 114 plain lines, got ${Object.keys(PLAIN).length}`);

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
.pager a { text-decoration: none; display: inline-flex; align-items: center; justify-content: center; min-height: 44px; min-width: 44px; }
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
#lectura { margin-top: 1rem; }
@media (max-width: 420px) {
  body { padding: 22px 16px 64px; font-size: 18.5px; }
  h1 { font-size: 1.72rem; }
}
`.trim();

function shell({ title, description, canonical, image, imageAlt, jsonLd, body, ogType, extraScript = '' }) {
  const img = image ? `${SITE}${image}` : `${SITE}/dona-lupe.jpg`;
  const alt = imageAlt || 'Doña Lupe';
  const ld = JSON.stringify(jsonLd).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="es-MX">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<link rel="alternate" hreflang="es-MX" href="${esc(canonical)}">
<link rel="alternate" hreflang="x-default" href="${esc(canonical)}">
<meta name="theme-color" content="#F3EBDD">
<meta property="og:type" content="${ogType || 'article'}">
<meta property="og:locale" content="es_MX">
<meta property="og:site_name" content="Doña Lupe">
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
<a class="skip" href="#contenido">Ir al contenido</a>
<header>
  <p class="brand"><a data-home href="/">Doña Lupe</a></p>
</header>
<main id="contenido">
${body}
</main>
<script>
(function () {
  var c = new URLSearchParams(location.search).get('c');
  if (!c || !/^[a-z0-9_-]{2,30}$/i.test(c)) return;
  var q = '?c=' + encodeURIComponent(c.toLowerCase());
  document.querySelectorAll('[data-home]').forEach(function (a) { a.setAttribute('href', '/' + q); });
  document.querySelectorAll('a[href^="/significados"], a[href^="/tarot-gratis"], a[href^="/tarot-del-amor-gratis"], a[href^="/combinaciones-baraja-gitana"], a[href^="/baraja-gitana-36-cartas"], a[href^="/ask"]').forEach(function (a) {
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
  return `<p class="note">Doña Lupe es un personaje de ficción. Las lecturas las escribe una inteligencia artificial. Solo para mayores de 18 años y para entretenerte. No sustituyen orientación médica, legal, financiera ni psicológica, y no prometen salud, dinero ni un resultado.</p>
<p class="meta"><a data-home href="/">Abrir la app</a> · <a href="/tarot-gratis">Tarot gratis</a> · <a href="/tarot-del-amor-gratis">Tarot del amor gratis</a> · <a href="/combinaciones-baraja-gitana">Combinaciones de la Baraja Gitana</a> · <a href="/baraja-gitana-36-cartas">Baraja de 36 o de 48</a> · <a href="/terminos.html">Términos</a> · <a href="/privacidad.html">Privacidad</a></p>`;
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
  const page = opts.page || 'significados';
  const href = readingHref({ deck, focus: opts.focus, page });
  const label = opts.label
    || (deck === 'cigano' ? 'Échate una lectura gratis de Baraja Gitana' : 'Échate una lectura gratis de Tarot');
  const top = opts.top ? ' cta-top' : '';
  return `<a class="cta${top}" data-cta href="${esc(href)}">${esc(label)}</a>`;
}

function readingLine(deck, page) {
  const gitana = deck === 'cigano';
  const href = readingHref({ deck, page });
  const anchor = gitana ? 'Échate una lectura gratis de Baraja Gitana' : 'Échate una lectura gratis de Tarot';
  return `<p class="cta-note">¿Quieres ver cómo cae esta carta en tu pregunta? <a data-cta href="${esc(href)}">${anchor}</a> con lo que te está pesando.</p>
${cta({ deck, page, top: true })}`;
}

function cardHeading(key, name, gitana) {
  if (gitana) return `Carta ${numberOf(key)} de la Baraja Gitana: ${name}`;
  if (key.startsWith('major_')) return `${name}, arcano ${numberOf(key)} del Tarot`;
  return `${name} en el Tarot: significado`;
}

function crumbs(deckLabel, deckHref, current) {
  const tail = current ? ` · ${esc(current)}` : '';
  return `<p class="crumb"><a data-home href="/">Inicio</a> · <a href="/significados">Significados</a> · <a href="${deckHref}">${esc(deckLabel)}</a>${tail}</p>`;
}

function articleLd({ headline, description, canonical, image }) {
  return {
    '@type': 'Article',
    headline,
    description,
    inLanguage: 'es-MX',
    mainEntityOfPage: canonical,
    image: `${SITE}${image}`,
    author: { '@type': 'Organization', name: 'Doña Lupe', url: SITE },
    publisher: { '@type': 'Organization', name: 'Doña Lupe', url: SITE },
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

function cardBlurb(name, gitana) {
  const where = gitana ? 'en la Baraja Gitana' : 'en el tarot';
  const text = `Qué significa ${name} ${where}: su sentido general, en el amor, en el trabajo y el consejo de Doña Lupe. Saca tu carta del día gratis.`;
  if (text.length > 154) throw new Error(`blurb for ${name} is ${text.length} chars`);
  return text;
}

const HUB_BLURBS = {
  index: 'Qué significan las cartas del Tarot y de la Baraja Gitana: su sentido, en el amor, en el trabajo y el consejo de Doña Lupe.',
  tarot: 'Qué significan las 78 cartas del Tarot: sentido general, al derecho y al revés, en el amor, en el trabajo y el consejo de Doña Lupe.',
  gitana: 'Qué significan las 36 cartas de la Baraja Gitana: su sentido general, en el amor, en el trabajo y el consejo de Doña Lupe.',
};
for (const [id, text] of Object.entries(HUB_BLURBS)) {
  if (text.length > 154) throw new Error(`hub blurb ${id} is ${text.length} chars`);
}

function renderCard(key, index, order) {
  const copy = COPY[key];
  const name = NAMES[key];
  const gitana = key.startsWith('cigano_');
  const description = cardBlurb(name, gitana);
  const deckLabel = gitana ? 'Baraja Gitana' : 'Tarot';
  const deckHref = gitana ? '/significados/baraja-gitana' : '/significados/tarot';
  const path = cardPath(key);
  const canonical = `${SITE}${path}`;
  const h1 = cardHeading(key, name, gitana);
  const title = `${h1} | Doña Lupe`;
  const img = imagePath(key);
  const { w, h } = jpegSize(join(ROOT, 'public', img));
  const prev = index > 0 ? order[index - 1] : null;
  const next = index < order.length - 1 ? order[index + 1] : null;
  const alt = gitana
    ? `Carta ${numberOf(key)}, ${name}, de la Baraja Gitana`
    : `Carta ${name} del Tarot`;

  const middle = gitana
    ? `<h2>Combinaciones</h2>
<p>¿Sacaste otras cartas junto con esta? Elige las tuyas y lee gratis la <a href="/combinaciones-baraja-gitana">interpretación de combinaciones de la Baraja Gitana</a>.</p>
${copy.combos
  .map((combo) => {
    const other = NAMES[combo.key];
    return `<h3><a href="${cardPath(combo.key)}">${esc(name)} y ${esc(other)}</a></h3>
<p>${esc(combo.text)}</p>`;
  })
  .join('\n')}`
    : `<h2>Al derecho</h2>
<p>${esc(copy.upright)}</p>
<h2>Invertida</h2>
<p>${esc(copy.reversed)}</p>`;

  const love = LOVE_KEYS.has(key)
    ? `<p>Si tu duda es de pareja o de cariño, haz tu primera <a href="/tarot-del-amor-gratis">lectura de tarot del amor gratis</a> con tu propia pregunta.</p>`
    : '';

  const indexLink = gitana
    ? `<p>¿Buscas otra carta por el número o por el nombre? Mira <a href="/significados/baraja-gitana">las 36 cartas de la Baraja Gitana</a> con el sentido corto de cada una. Si llegaste por la baraja española de 48, te explico la diferencia en <a href="/baraja-gitana-36-cartas">Baraja Gitana de 36 cartas</a>.</p>`
    : `<p>¿Buscas otra carta por el número o por el nombre? Mira <a href="/significados/tarot">las 78 cartas del Tarot</a> con el sentido corto de cada una.</p>`;

  const faqs = copy.faqs
    .map((f) => `<h3>${esc(f.q)}</h3>\n<p>${esc(f.a)}</p>`)
    .join('\n');

  const pager = `<nav class="pager" aria-label="Cartas vecinas">
${prev ? `<a href="${cardPath(prev)}">← ${esc(NAMES[prev])}</a>` : '<span></span>'}
<a href="${deckHref}">Índice</a>
${next ? `<a href="${cardPath(next)}">${esc(NAMES[next])} →</a>` : '<span></span>'}
</nav>`;

  const deck = gitana ? 'cigano' : 'tarot';
  const body = `${crumbs(deckLabel, deckHref, name)}
<h1>${esc(h1)}</h1>
<p class="plain">${esc(PLAIN[key])}</p>
${readingLine(deck, path)}
<figure class="card">
  <img src="${img}" width="${w}" height="${h}" alt="${esc(alt)}">
  <figcaption>${esc(alt)}</figcaption>
</figure>
<p class="lead">${esc(copy.intro)}</p>
<h2>Significado general</h2>
<p>${esc(copy.geral)}</p>
<h2>En el amor</h2>
<p>${esc(copy.amor)}</p>
${love}
<h2>En el trabajo</h2>
<p>${esc(copy.trabajo)}</p>
<h2>Consejo</h2>
<p>${esc(copy.consejo)}</p>
${middle}
${indexLink}
<h2>Preguntas frecuentes</h2>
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
  writePage(path.replace(/^\/significados\//, ''), html);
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
  const label = kind === 'gitana'
    ? 'Buscar carta de la Baraja Gitana por el nombre o por el número'
    : kind === 'tarot'
      ? 'Buscar carta de Tarot por el nombre o por el número'
      : 'Buscar carta por el nombre o por el número';
  const placeholder = kind === 'gitana' ? 'Ej.: 36, cruz, jinete' : kind === 'tarot' ? 'Ej.: 0, muerte, oros' : 'Ej.: 36, cruz, muerte';
  return `<form class="busca" role="search" method="get" action="">
<label for="busca-carta">${esc(label)}</label>
<input id="busca-carta" name="q" type="search" maxlength="80" autocomplete="off" enterkeyhint="search" placeholder="${esc(placeholder)}">
<p class="hint">La lista completa sigue abajo, aunque no haya JavaScript. Escribe el número o el nombre para filtrar.</p>
<p class="hint" id="busca-vacia" hidden>Ninguna carta con ese nombre o número. Borra la búsqueda para ver la lista entera.</p>
</form>`;
}

function searchScript() {
  return `<script>
(function () {
  var input = document.getElementById('busca-carta');
  if (!input) return;
  var empty = document.getElementById('busca-vacia');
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
    document.querySelectorAll('h2').forEach(function (h2) {
      var next = h2.nextElementSibling;
      var note = next && next.classList && next.classList.contains('meta') ? next : null;
      var list = note ? note.nextElementSibling : next;
      if (!list || !list.classList || !list.classList.contains('cards')) return;
      var any = false;
      list.querySelectorAll('li').forEach(function (li) { if (!li.hidden) any = true; });
      h2.hidden = Boolean(q) && !any;
      if (note) note.hidden = Boolean(q) && !any;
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
  const canonical = `${SITE}/significados/${rel}`.replace(/\/$/, '');
  const lists = sections
    ? sections
        .map((section) => `<h2>${esc(section.heading)}</h2>\n${section.note ? `<p class="meta">${esc(section.note)}</p>` : ''}\n${cardList(section.items)}`)
        .join('\n')
    : cardList(items);
  const page = rel ? `/significados/${rel}` : '/significados';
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
    image: '/dona-lupe.jpg',
    imageAlt: 'Retrato de Doña Lupe',
    ogType: 'website',
    extraScript: search ? searchScript() : '',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: h1,
      description,
      inLanguage: 'es-MX',
      url: canonical,
      isPartOf: { '@type': 'WebSite', name: 'Doña Lupe', url: SITE },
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

function baseSitemapUrls() {
  const xml = readFileSync(join(STATIC, 'sitemap.xml'), 'utf8');
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)].map((m) => [m[1], m[2]]);
  const keep = urls.filter(([loc]) => (
    !loc.includes('/significados')
    && !loc.endsWith('/tarot-gratis')
    && !loc.endsWith('/tarot-del-amor-gratis')
    && !loc.endsWith('/combinaciones-baraja-gitana')
    && !loc.endsWith('/baraja-gitana-36-cartas')
  ));
  if (keep.length !== 6) throw new Error(`expected 6 existing sitemap URLs, found ${keep.length}`);
  const wanted = [
    'https://donalupe.app/',
    'https://donalupe.app/terminos.html',
    'https://donalupe.app/privacidad.html',
    'https://donalupe.app/creadores.html',
    'https://donalupe.app/terminos-creadores.html',
    'https://donalupe.app/terminos-creadores-us.html',
  ];
  for (const loc of wanted) {
    if (!keep.some(([u]) => u === loc)) throw new Error(`sitemap lost ${loc}`);
  }
  return keep;
}

function renderTarotGratis() {
  const h1 = 'Tarot gratis en línea con Doña Lupe';
  const title = 'Tarot gratis en línea | Doña Lupe';
  const description =
    'Tarot gratis en línea con Doña Lupe: carta del día y una pregunta, con Tarot o Baraja Gitana. Sin pagar.';
  if (description.length > 154) throw new Error(`tarot-gratis description is ${description.length}`);
  const canonical = `${SITE}/tarot-gratis`;
  const prose = [
    `Si llegaste buscando tarot gratis en línea, siéntate. Soy Doña Lupe. En la app te echo la carta del día, de Tarot, todos los días, y no te la cobro. Además tienes una pregunta gratis: la pides con el Tarot o con la Baraja Gitana, la que te haga más sentido ese rato. Las cartas salen al azar. El texto lo escribe una inteligencia artificial con mi voz. Sirve para pensarlo y para entretenerte. No te marco el futuro como si ya estuviera firmado, y no te prometo salud, dinero ni el resultado de un juicio.`,
    `Una lectura de tarot gratis, en esta casa, son dos cosas y las dos caben sin pagar. La primera es la carta del día: una sola carta del Tarot de 78, mayor o menor. La volteas, lees lo de hoy y mañana hay otra. Sigue siendo gratis siempre, aunque ya hayas usado la pregunta.`,
    `La segunda es una pregunta. Una, para estrenar. Tú la escribes y eliges la baraja. Si eliges Tarot, la tirada usa esas 78 cartas y una puede salir al derecho o invertida. Invertida no es maldición: es el mismo dibujo, visto de cabeza. Si eliges Baraja Gitana, es una baraja más corta, de 36 cartas: el Jinete trae un recado, la Casa es el techo, el Corazón es el afecto, la Llave es lo que abre. En esa pregunta gratis usas una baraja, no las dos juntas.`,
    `Cuando esa pregunta se gasta, lo que sigue ya no es gratis. Si un día quieres más, el precio se ve en la app antes de que pagues. Aquí no te lo invento. La carta del día no se acaba. Si vuelves varios días, a veces la casa suelta un regalo: otra pregunta o una lectura especial. No es todos los días, no es dinero y no sustituye la carta de la mañana.`,
    `Una buena pregunta se contesta con una imagen, no con un sí o un no de adivina. "¿Me va a escribir el viernes?" cierra la puerta. "¿Qué necesito ver de esta relación?" la deja abierta. "¿Me van a ascender este mes?" pide una fecha que yo no tengo. "¿Qué me estorba en este trabajo?" sí se puede mirar en la mesa. Habla de ti. La carta no lee lo que otra persona piensa, ni firma nada por ella. Si la duda es de dinero, puede hablar de cómo estás tratando el asunto: si te aferras, si postergas, si el miedo decide por ti. No te dice un monto ni el día de un pago. Si lo que te duele es el cuerpo, o un juicio, eso se lo preguntas a quien estudió para atenderlo. Yo no sustituyo al médico, al abogado ni a quien te lleva las cuentas.`,
    `Escribe lo que de verdad te pesa, con tus palabras de todos los días. Una frase clara alcanza. Si la pregunta está tan cerrada que solo admite un veredicto, ábrela: qué temes, qué quieres entender, qué decisión estás empujando. No le pidas a la carta que te quite la responsabilidad. Una lectura gratis te da un espejo. El paso lo das tú.`,
    `Antes de tirar, puedes leer qué quiere decir una carta. No sustituye tu lectura: te enseña el idioma de la mesa. La Muerte no anuncia que alguien vaya a morir. Habla de cierres.`,
    `¿Este tarot gratis predice lo que va a pasar? No. Las cartas salen al azar y el texto es para reflexionar. No es un pronóstico cerrado. Si alguien te vende certeza, no soy yo.`,
    `¿Qué es gratis de verdad, hoy? La carta del día, todos los días, de Tarot. Y una pregunta, con Tarot o con Baraja Gitana. La carta del día no se cobra nunca. La pregunta gratis es una. Lo demás, si lo quieres, se paga, y el precio se muestra en la app antes de cobrar.`,
    `¿La carta del día es Baraja Gitana? No. Es de Tarot, una carta del mazo de 78. La Baraja Gitana entra cuando haces la pregunta y la eliges. Las dos viven en la misma app. No te las mezclo en la carta de la mañana.`,
    `¿Me sirve para saber si me van a pagar o si me voy a aliviar? No para eso. Una carta puede ayudarte a ver cómo te estás parando frente al dinero o frente a un susto, y ahí se acaba. Un pago, una enfermedad o un juicio no se resuelven en una tirada. Aquí el tarot gratis es entretenimiento y una plática contigo, para mayores de 18 años.`,
  ];
  const words = prose
    .join(' ')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
  if (words < 600 || words > 900) throw new Error(`tarot-gratis body has ${words} words`);

  const body = `<p class="crumb"><a data-home href="/">Inicio</a> · Tarot gratis</p>
<h1>${esc(h1)}</h1>
<p class="lead">${esc(prose[0])}</p>
<h2>Qué incluye el tarot gratis</h2>
<p>${esc(prose[1])}</p>
<p>${esc(prose[2])}</p>
<p>${esc(prose[3])}</p>
<h2>Cómo pedir una buena pregunta</h2>
<p>${esc(prose[4])}</p>
<p>${esc(prose[5])}</p>
<h2>Cartas para leer antes de tirar</h2>
<p>${esc(prose[6])} El índice del <a href="/significados/tarot">Tarot</a> y el de la <a href="/significados/baraja-gitana">Baraja Gitana</a> están abiertos. De una en una: <a href="/significados/tarot/el-loco">El Loco</a>, <a href="/significados/tarot/los-enamorados">Los Enamorados</a>, <a href="/significados/tarot/la-muerte">La Muerte</a>, <a href="/significados/tarot/el-sol">El Sol</a>, <a href="/significados/baraja-gitana/el-jinete">El Jinete</a> y <a href="/significados/baraja-gitana/el-corazon">El Corazón</a>.</p>
<p>Esta página es el tarot gratis de todos los días: la carta de la mañana y la primera pregunta, con la baraja que elijas. Si lo que buscas es una lectura de amor, entra al <a href="/tarot-del-amor-gratis">tarot del amor gratis</a>.</p>
<h2>Preguntas frecuentes</h2>
<h3>${esc('¿Este tarot gratis predice lo que va a pasar?')}</h3>
<p>${esc(prose[7].replace(/^¿[^?]+\?\s*/, ''))}</p>
<h3>${esc('¿Qué es gratis de verdad, hoy?')}</h3>
<p>${esc(prose[8].replace(/^¿[^?]+\?\s*/, ''))}</p>
<h3>${esc('¿La carta del día es Baraja Gitana?')}</h3>
<p>${esc(prose[9].replace(/^¿[^?]+\?\s*/, ''))}</p>
<h3>${esc('¿Me sirve para saber si me van a pagar o si me voy a aliviar?')}</h3>
<p>${esc(prose[10].replace(/^¿[^?]+\?\s*/, ''))}</p>
${cta({ deck: 'tarot', page: '/tarot-gratis', label: 'Saca tu carta del día gratis' })}
${footer()}`;

  const html = shell({
    title,
    description,
    canonical,
    image: '/dona-lupe.jpg',
    imageAlt: 'Retrato de Doña Lupe',
    ogType: 'website',
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          name: h1,
          description,
          inLanguage: 'es-MX',
          url: canonical,
          isPartOf: { '@type': 'WebSite', name: 'Doña Lupe', url: SITE },
        },
        faqLd([
          { q: '¿Este tarot gratis predice lo que va a pasar?', a: prose[7].replace(/^¿[^?]+\?\s*/, '') },
          { q: '¿Qué es gratis de verdad, hoy?', a: prose[8].replace(/^¿[^?]+\?\s*/, '') },
          { q: '¿La carta del día es Baraja Gitana?', a: prose[9].replace(/^¿[^?]+\?\s*/, '') },
          { q: '¿Me sirve para saber si me van a pagar o si me voy a aliviar?', a: prose[10].replace(/^¿[^?]+\?\s*/, '') },
        ]),
      ],
    },
    body,
  });
  const file = join(STATIC, 'tarot-gratis', 'index.html');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  console.log(`tarot-gratis words ${words}, description ${description.length} chars`);
}

function writeStatic(rel, html) {
  const file = join(STATIC, rel, 'index.html');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

function renderCombinaciones(gitana) {
  const h1 = 'Combinaciones de la Baraja Gitana';
  const title = 'Combinaciones de la Baraja Gitana: dos o tres cartas | Doña Lupe';
  const description =
    'Elige dos o tres cartas de la Baraja Gitana de 36 y lee gratis el sentido de la combinación. Luego echa una lectura sobre tu pregunta.';
  if (description.length < 90 || description.length > 160) throw new Error(`combinaciones description ${description.length}`);
  const canonical = `${SITE}/combinaciones-baraja-gitana`;
  const faqs = [
    {
      q: '¿La combinación de las cartas predice el futuro?',
      a: 'No. El texto junta el sentido conocido de cada carta para que pienses la mesa. No es sentencia, no marca fecha y no sustituye tu decisión.',
    },
    {
      q: '¿Tengo que registrarme para ver la combinación?',
      a: 'No. Eliges las cartas en esta página y lees el sentido al momento, gratis. La lectura personal sobre tu pregunta es otro paso, en la app, y la primera también es gratis.',
    },
    {
      q: '¿Puedo repetir la misma carta?',
      a: 'En la baraja de verdad la carta no se repite. Si marcas la misma dos veces, te aviso y leo el tema en doble, para que la página no se trabe.',
    },
    {
      q: '¿Y si elijo solo una carta?',
      a: 'La combinación empieza con dos. Con una sola, la página pide la segunda. El sentido de cada carta sigue en las páginas de la Baraja Gitana.',
    },
  ];
  const cards = {};
  for (const key of gitana) {
    const copy = COPY[key];
    cards[key] = {
      key,
      n: numberOf(key),
      name: NAMES[key],
      href: cardPath(key),
      plain: PLAIN[key],
      geral: copy.geral,
      amor: copy.amor,
      trabajo: copy.trabajo,
      consejo: copy.consejo,
      combos: copy.combos,
    };
  }
  const payload = JSON.stringify(cards).replace(/</g, '\\u003c');
  const options = gitana
    .map((key) => `<option value="${key}">${numberOf(key)} — ${esc(NAMES[key])}</option>`)
    .join('\n');
  const list = gitana
    .map((key) => `<li><a href="${cardPath(key)}"><span class="n">${numberOf(key)}</span><span class="txt"><span>${esc(NAMES[key])}</span><span class="resumo">${esc(PLAIN[key])}</span></span></a></li>`)
    .join('\n');
  const sample = interpretCombination(cards, ['cigano_24', 'cigano_25']);
  const body = `<p class="crumb"><a data-home href="/">Inicio</a> · <a href="/significados/baraja-gitana">Baraja Gitana</a> · Combinaciones</p>
<h1>${esc(h1)}</h1>
<p class="lead">En la Baraja Gitana de 36 la carta casi nunca habla sola. El Jinete junto a La Carta es un recado escrito. El Corazón junto al Anillo es un cariño que quiere forma. Aquí eliges dos cartas, y si quieres una tercera, y lees al momento un sentido de la combinación, gratis, sin registrarte. El texto se arma con el sentido de cada carta. Sirve para estudiar la mesa. No sirve para sentenciar tu vida.</p>
<p>Elige dos cartas, y si quieres una tercera. Hacen falta por lo menos dos. Si eliges la misma carta dos veces, te aviso y leo el tema en doble. Si eliges solo una, pido la segunda. Cuando aparezca la lectura de la combinación, y la duda sea tu propia pregunta, el botón rojo abre una lectura personal gratis de Baraja Gitana.</p>
<h2>Elige las cartas</h2>
<p class="meta">Las 36 cartas están en las listas, con el número. La tercera es opcional. Esta no es la baraja española de 48.</p>
<form id="mesa-form" class="escolhe">
<label for="carta-1">Primera carta</label>
<select id="carta-1" name="c1"><option value="">Elige la primera carta</option>
${options}
</select>
<label for="carta-2">Segunda carta</label>
<select id="carta-2" name="c2"><option value="">Elige la segunda carta</option>
${options}
</select>
<label for="carta-3">Tercera carta, si la tienes</label>
<select id="carta-3" name="c3"><option value="">Ninguna tercera carta</option>
${options}
</select>
<div class="acoes">
<button type="submit" id="leer">Ver el sentido de la combinación</button>
<button type="button" class="sec" id="limpiar">Limpiar la mesa</button>
</div>
</form>
<noscript><p>Para leer la combinación en esta página, activa JavaScript. La lista de las 36 cartas, con el sentido de cada una, sigue abajo.</p></noscript>
<div id="lectura" hidden></div>
<p class="aviso" id="aviso" hidden></p>
<div id="lectura-cta" hidden>
${cta({ deck: 'cigano', page: '/combinaciones-baraja-gitana', label: 'Échate una lectura gratis de Baraja Gitana sobre tu pregunta' })}
</div>
<h2>Cómo leo dos cartas juntas</h2>
<p>Primero digo qué es cada carta, en una línea. Después, si esa pareja ya tiene un texto conocido en mi mesa, uso ese texto. Si no lo tiene, junto el sentido general de las dos y miro el amor y el trabajo. La tercera carta, cuando entra, cambia el tono: no borra las otras, solo muestra el modo en que anda el asunto.</p>
<p>Un ejemplo de la casa: ${esc(sample.title)}. ${esc(sample.paragraphs[0])}</p>
<p>Para estudiar carta por carta, abre <a href="/significados/baraja-gitana">las 36 cartas de la Baraja Gitana</a>. Si buscabas la baraja de 48, la diferencia está en <a href="/baraja-gitana-36-cartas">Baraja Gitana de 36 cartas</a>.</p>
<h2>Las 36 cartas, con el número</h2>
<ul class="cards">
${list}
</ul>
<h2>Preguntas frecuentes</h2>
${faqs.map((f) => `<h3>${esc(f.q)}</h3>\n<p>${esc(f.a)}</p>`).join('\n')}
${cta({ deck: 'cigano', page: '/combinaciones-baraja-gitana', label: 'Échate una lectura gratis de Baraja Gitana' })}
${footer()}`;

  const extraScript = `<script type="application/json" id="cartas-datos">${payload}</script>
<script>
(function () {
  var dataEl = document.getElementById('cartas-datos');
  if (!dataEl) return;
  var CARDS = JSON.parse(dataEl.textContent);
  var aviso = document.getElementById('aviso');
  var lectura = document.getElementById('lectura');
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
    if (keys.length < 2) return { ok: false, title: 'Faltan cartas', paragraphs: ['Elige por lo menos dos cartas. Una sola ya tiene su página; la combinación empieza cuando entra la segunda a la mesa.'] };
    if (keys.length > 3) return { ok: false, title: 'Cartas de más', paragraphs: ['En esta página leo dos cartas, y máximo tres.'] };
    var unique = [];
    keys.forEach(function (k) { if (unique.indexOf(k) === -1) unique.push(k); });
    if (unique.length === 1) {
      var card = CARDS[unique[0]];
      return { ok: true, title: card.name + ' en doble', paragraphs: [
        'Elegiste ' + card.name + ' dos veces. En la baraja de verdad la carta no se repite. Aquí leo el tema en doble: ' + card.plain,
        firstSentence(card.geral),
        'En el amor: ' + firstSentence(card.amor),
        'Consejo: ' + card.consejo
      ] };
    }
    var chosen = unique.map(function (k) { return CARDS[k]; });
    var a = chosen[0], b = chosen[1], c = chosen[2];
    var paragraphs = [];
    paragraphs.push(a.name + ' habla de ' + lower(a.plain) + ' ' + b.name + ' habla de ' + lower(b.plain));
    var written = lookup(a.key, b.key);
    if (written) paragraphs.push(written);
    else paragraphs.push('Juntas, ' + a.name + ' y ' + b.name + ' piden que leas un asunto a la luz del otro. ' + firstSentence(a.geral) + ' ' + firstSentence(b.geral));
    paragraphs.push(a.name + ', en el amor: ' + firstSentence(a.amor));
    paragraphs.push(b.name + ', en el amor: ' + firstSentence(b.amor));
    paragraphs.push(a.name + ', en el trabajo: ' + firstSentence(a.trabajo));
    paragraphs.push(b.name + ', en el trabajo: ' + firstSentence(b.trabajo));
    if (c) {
      paragraphs.push('La tercera carta, ' + c.name + ', entra como el tono de la mesa: ' + c.plain);
      var extra = lookup(a.key, c.key) || lookup(b.key, c.key);
      paragraphs.push(extra || (c.name + ' no borra las dos primeras. Muestra el modo en que anda el asunto: ' + firstSentence(c.geral)));
      paragraphs.push('Consejo de la mesa: ' + a.consejo + ' ' + c.consejo);
    } else {
      paragraphs.push('Consejo de la mesa: ' + a.consejo + ' ' + b.consejo);
    }
    return { ok: true, title: c ? a.name + ', ' + b.name + ' y ' + c.name : a.name + ' y ' + b.name, paragraphs: paragraphs };
  }
  function currentPick() {
    return ['carta-1', 'carta-2', 'carta-3'].map(function (id) { return document.getElementById(id).value; }).filter(Boolean);
  }
  function parkCta() {
    var ctaBox = document.getElementById('lectura-cta');
    if (!ctaBox) return null;
    if (ctaBox.parentNode === lectura) lectura.parentNode.insertBefore(ctaBox, lectura.nextSibling);
    ctaBox.hidden = true;
    return ctaBox;
  }
  document.getElementById('limpiar').addEventListener('click', function () {
    document.getElementById('carta-1').value = '';
    document.getElementById('carta-2').value = '';
    document.getElementById('carta-3').value = '';
    parkCta();
    lectura.hidden = true;
    lectura.innerHTML = '';
    showAviso('');
  });
  document.getElementById('mesa-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var picked = currentPick();
    var uniqueCount = picked.filter(function (key, i) { return picked.indexOf(key) === i; }).length;
    var ctaBox = parkCta();
    if (picked.length === 0) {
      lectura.hidden = true;
      showAviso('Elige por lo menos dos cartas para que lea la combinación.');
      return;
    }
    if (picked.length === 1) {
      var only = interpret(picked);
      lectura.hidden = false;
      lectura.innerHTML = '<h2></h2>';
      lectura.querySelector('h2').textContent = only.title;
      only.paragraphs.forEach(function (p) {
        var node = document.createElement('p');
        node.textContent = p;
        lectura.appendChild(node);
      });
      showAviso('Falta la segunda carta.');
      return;
    }
    var result = interpret(picked);
    lectura.hidden = false;
    lectura.innerHTML = '<h2></h2>';
    lectura.querySelector('h2').textContent = result.title;
    result.paragraphs.forEach(function (p) {
      var node = document.createElement('p');
      node.textContent = p;
      lectura.appendChild(node);
    });
    if (picked.length !== uniqueCount && uniqueCount > 1) {
      showAviso('Repetiste una carta. En la baraja de verdad no sale dos veces. Leí las cartas distintas.');
    } else {
      showAviso(result.ok ? '' : result.paragraphs[0]);
    }
    if (ctaBox && result.ok) {
      ctaBox.hidden = false;
      if (lectura.querySelector('h2') && lectura.querySelector('h2').nextSibling) {
        lectura.insertBefore(ctaBox, lectura.querySelector('h2').nextSibling);
      } else {
        lectura.appendChild(ctaBox);
      }
    }
    lectura.scrollIntoView({ block: 'start' });
  });
})();
</script>`;

  const html = shell({
    title,
    description,
    canonical,
    image: '/dona-lupe.jpg',
    imageAlt: 'Retrato de Doña Lupe',
    ogType: 'website',
    extraScript,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          name: h1,
          description,
          inLanguage: 'es-MX',
          url: canonical,
          isPartOf: { '@type': 'WebSite', name: 'Doña Lupe', url: SITE },
        },
        faqLd(faqs),
      ],
    },
    body,
  });
  writeStatic('combinaciones-baraja-gitana', html);
}

function renderTarotAmor() {
  const h1 = 'Tarot del amor gratis';
  const title = 'Tarot del amor gratis: primera pregunta con Doña Lupe';
  const description =
    'Tarot del amor gratis con Doña Lupe: haz la primera pregunta de tres cartas sobre tu relación, con tus propias palabras.';
  if (description.length < 90 || description.length > 160) throw new Error(`amor description ${description.length}`);
  if (title.length > 70) throw new Error(`amor title ${title.length}`);
  const canonical = `${SITE}/tarot-del-amor-gratis`;
  const faqs = [
    {
      q: '¿El tarot del amor dice si esa persona vuelve?',
      a: 'No. La lectura habla de lo que está en juego en el cariño, en la plática y en tu lugar. Que alguien se quede o se vaya depende de la vida real, no de una carta sola.',
    },
    {
      q: '¿La primera pregunta de amor es gratis?',
      a: 'Sí. La primera pregunta, con tres cartas de Tarot, es gratis. Tú escribes tu duda de relación. Lo que venga después es de paga, y el precio aparece en la app antes de cualquier cobro.',
    },
    {
      q: '¿Tengo que estar en una relación para preguntar?',
      a: 'No. Puedes preguntar por alguien que estás conociendo, por un alejamiento, o por tu propio modo de querer. Habla de ti, no de lo que otra persona piensa o siente.',
    },
    {
      q: '¿Quién puede usarlo?',
      a: 'Solo mayores de 18 años. Doña Lupe es un personaje, los textos los escribe una inteligencia artificial y sirven de conversación, nunca en lugar de orientación médica, legal o financiera.',
    },
  ];
  const href = readingHref({ deck: 'tarot', focus: 'love', page: '/tarot-del-amor-gratis' });
  const body = `<p class="crumb"><a data-home href="/">Inicio</a> · Tarot del amor gratis</p>
<h1>${esc(h1)}</h1>
<p class="lead">Si la duda es de amor, siéntate. Soy Doña Lupe. En esta página vas directo a la primera pregunta gratis, con tres cartas de Tarot, y escribes lo que te pesa en la relación con tus palabras. No hace falta inventar una frase bonita. Hace falta que sea tu pregunta.</p>
<p>El tarot del amor no es para arrancarle un sí o un no a la otra persona. Es para mirar lo que tú sientes, lo que está confuso y el siguiente paso que te toca. Las cartas salen al azar. El texto lo escribe una inteligencia artificial, con mi voz. Sirve para pensarlo. No sirve para sentenciar a nadie, ni para saber qué siente alguien más.</p>
<a class="cta cta-top" data-cta href="${esc(href)}">Hacer mi primera lectura de tarot del amor gratis</a>
<h2>Cómo hacer la pregunta</h2>
<p>Una pregunta buena abre la plática. “¿Me va a hablar hoy?” cierra la puerta. “¿Qué necesito ver de esta relación?” deja espacio en la mesa. Habla de ti. La carta no lee el pensamiento de nadie.</p>
<p>Si todavía no hiciste la primera lectura, la app pide unas cosas simples: nombre, cumpleaños y lo que más importa ahora. En el amor, dejo ese tema marcado. Después escribes la pregunta y volteas las tres cartas.</p>
<p>La carta del día sigue gratis, siempre. La primera pregunta también. Cuando esa pregunta se acaba, lo que sigue es de paga, y el precio aparece antes de que decidas. El tarot gratis de todos los días, con carta del día y la primera pregunta en la baraja que elijas, está en <a href="/tarot-gratis">tarot gratis en línea</a>.</p>
<h2>Cartas que mucha gente busca en el amor</h2>
<ul class="plain">
<li><a href="/significados/baraja-gitana/el-corazon">El Corazón, carta 24 de la Baraja Gitana</a></li>
<li><a href="/significados/baraja-gitana/el-jardin">El Jardín, carta 20 de la Baraja Gitana</a></li>
<li><a href="/significados/baraja-gitana/el-caballero">El Caballero, carta 28 de la Baraja Gitana</a></li>
<li><a href="/significados/tarot/as-de-espadas">As de Espadas en el Tarot</a></li>
<li><a href="/significados/tarot/tres-de-oros">Tres de Oros en el Tarot</a></li>
<li><a href="/significados/tarot/los-enamorados">Los Enamorados, arcano 6 del Tarot</a></li>
</ul>
<h2>Preguntas frecuentes</h2>
${faqs.map((f) => `<h3>${esc(f.q)}</h3>\n<p>${esc(f.a)}</p>`).join('\n')}
<a class="cta" data-cta href="${esc(href)}">Hacer mi primera lectura de tarot del amor gratis</a>
${footer()}`;

  const html = shell({
    title,
    description,
    canonical,
    image: '/dona-lupe.jpg',
    imageAlt: 'Retrato de Doña Lupe',
    ogType: 'website',
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          name: h1,
          description,
          inLanguage: 'es-MX',
          url: canonical,
          isPartOf: { '@type': 'WebSite', name: 'Doña Lupe', url: SITE },
        },
        faqLd(faqs),
      ],
    },
    body,
  });
  writeStatic('tarot-del-amor-gratis', html);
}

function renderBaraja36() {
  const h1 = 'Baraja Gitana de 36 cartas';
  const title = 'Baraja Gitana de 36 cartas: no es la de 48 | Doña Lupe';
  const description =
    'La Baraja Gitana de Doña Lupe es de 36 cartas, no la baraja española de 48. Mira la diferencia y echa una tirada gratis.';
  if (description.length < 90 || description.length > 160) throw new Error(`baraja 36 description ${description.length}`);
  if (title.length > 70) throw new Error(`baraja 36 title ${title.length}`);
  const canonical = `${SITE}/baraja-gitana-36-cartas`;
  const faqs = [
    {
      q: '¿Esta es la baraja gitana de 48 cartas?',
      a: 'No. En México mucha gente llama baraja gitana a la baraja española de 48: oros, copas, espadas y bastos, con sota, caballo y rey. La de esta casa es otra: 36 cartas con figuras como el Jinete, la Casa, el Corazón y la Cruz.',
    },
    {
      q: '¿Ofrecen la baraja de 48?',
      a: 'No. Aquí no hay tirada con la baraja española de 48. Si buscas esa, estas páginas no son ese mazo. Si te sirve la de 36, el índice y la primera pregunta gratis sí están.',
    },
    {
      q: '¿La de 36 es lo mismo que el Lenormand?',
      a: 'Es la misma familia de 36 figuras: Jinete, Trébol, Barco, Casa, y así hasta la Cruz. En esta mesa la llamamos Baraja Gitana. No es el Tarot de 78 ni la baraja española de 48.',
    },
    {
      q: '¿Quién puede usarla?',
      a: 'Solo mayores de 18 años. Doña Lupe es un personaje, los textos los escribe una inteligencia artificial y sirven para reflexionar y entretenerte, no para prometer un resultado.',
    },
  ];
  const body = `<p class="crumb"><a data-home href="/">Inicio</a> · <a href="/significados/baraja-gitana">Baraja Gitana</a> · 36 cartas</p>
<h1>${esc(h1)}</h1>
<p class="lead">Si buscaste “baraja gitana” y esperabas 48 cartas de oros, copas, espadas y bastos, párate un segundo. En México ese nombre muchas veces apunta a la baraja española. La que uso yo es otra: 36 cartas, con figuras cortas, del Jinete a la Cruz. Aquí no ofrezco la de 48.</p>
${cta({ deck: 'cigano', page: '/baraja-gitana-36-cartas', label: 'Échate una lectura gratis de Baraja Gitana', top: true })}
<p>La baraja española de 48 se lee por palos y números, a veces con sota, caballo y rey. La Baraja Gitana de esta mesa se lee por dibujos: el Jinete trae un recado, la Casa es el techo, el Corazón es el afecto, la Llave es lo que abre. Son 36, no 48, y no se mezclan con el Tarot de 78.</p>
<p>Si llegaste por el significado de las 48, estas páginas no van a coincidir con ese mazo. Te lo digo claro para que no estudies una carta que yo no echo. Si te sirve la de 36, el índice tiene el sentido corto de cada figura, y la primera pregunta con esta baraja es gratis.</p>
<h2>Qué sí encuentras aquí</h2>
<p>Las 36 cartas, una por una, están en <a href="/significados/baraja-gitana">significado de la Baraja Gitana</a>. Si sacaste dos o tres juntas, puedes armar la mesa en <a href="/combinaciones-baraja-gitana">combinaciones de la Baraja Gitana</a>. El Tarot, que es otro mazo, está en <a href="/significados/tarot">significado de las cartas de Tarot</a>.</p>
<p>La primera pregunta gratis puede ser con esta Baraja Gitana de 36 o con el Tarot. Tú eliges una. No te las mezclo en la misma tirada.</p>
<h2>Preguntas frecuentes</h2>
${faqs.map((f) => `<h3>${esc(f.q)}</h3>\n<p>${esc(f.a)}</p>`).join('\n')}
${cta({ deck: 'cigano', page: '/baraja-gitana-36-cartas', label: 'Échate una lectura gratis de Baraja Gitana' })}
${footer()}`;

  const html = shell({
    title,
    description,
    canonical,
    image: '/dona-lupe.jpg',
    imageAlt: 'Retrato de Doña Lupe',
    ogType: 'website',
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          name: h1,
          description,
          inLanguage: 'es-MX',
          url: canonical,
          isPartOf: { '@type': 'WebSite', name: 'Doña Lupe', url: SITE },
        },
        faqLd(faqs),
      ],
    },
    body,
  });
  writeStatic('baraja-gitana-36-cartas', html);
}

function main() {
  const gitana = orderOf('cigano_');
  const tarot = [...orderOf('major_'), ...orderOf('wands_'), ...orderOf('cups_'), ...orderOf('swords_'), ...orderOf('pentacles_')];
  if (gitana.length !== 36) throw new Error(`baraja gitana is ${gitana.length}`);
  if (tarot.length !== 78) throw new Error(`tarot deck is ${tarot.length}`);
  validate([...gitana, ...tarot]);

  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });

  gitana.forEach((key, i) => renderCard(key, i, gitana));
  tarot.forEach((key, i) => renderCard(key, i, tarot));

  const gitanaItems = gitana.map((key) => ({
    href: cardPath(key),
    n: String(numberOf(key)),
    label: NAMES[key],
    plain: PLAIN[key],
  }));
  const tarotItems = tarot.map((key) => {
    const [suit, num] = key.split('_');
    return { href: cardPath(key), n: String(Number(num)), label: NAMES[key], group: suit, plain: PLAIN[key] };
  });

  renderIndex({
    rel: 'baraja-gitana',
    h1: 'Significado de las 36 cartas de la Baraja Gitana',
    title: 'Baraja Gitana: significado de las 36 cartas | Doña Lupe',
    description: HUB_BLURBS.gitana,
    intro:
      'La Baraja Gitana de mi mesa es de 36 cartas. En México las llamamos así: el Jinete, el Trébol, el Barco, la Casa, y de ahí hasta la Cruz. Son símbolos cortos, de conversación. Una sola carta ya alcanza para un recado. Dos juntas cambian la frase. En cada página te digo cómo la leo en el amor, en el trabajo y en el consejo, más tres combinaciones que veo seguido. Sirve para pensarlo. No sirve para sentenciar a nadie.',
    crumbsHtml: `<p class="crumb"><a data-home href="/">Inicio</a> · <a href="/significados">Significados</a> · Baraja Gitana</p>`,
    extra: `<p>Si buscabas el Tarot, el otro mazo está en <a href="/significados/tarot">significado de las cartas de Tarot</a>. Si sacaste dos o tres cartas juntas, abre la <a href="/combinaciones-baraja-gitana">interpretación de combinaciones de la Baraja Gitana</a>. Si llegaste buscando la baraja española de 48, te dejo clara la diferencia en <a href="/baraja-gitana-36-cartas">Baraja Gitana de 36 cartas</a>.</p>`,
    items: gitanaItems,
    search: 'gitana',
    deck: 'cigano',
  });

  renderIndex({
    rel: 'tarot',
    h1: 'Significado de las 78 cartas de Tarot',
    title: 'Tarot: significado de las 78 cartas | Doña Lupe',
    description: HUB_BLURBS.tarot,
    intro:
      'Este Tarot es el de 78: 22 arcanos mayores, del Loco al Mundo, y 56 menores repartidos en Bastos, Copas, Espadas y Oros. La carta al derecho enseña la energía que tiene camino. La invertida enseña el mismo dibujo cuando se traba, se exagera o hay que mirarlo de reojo. Invertida no quiere decir desgracia. Quiere decir que el símbolo pide otro trato. Aquí están todas, en el orden del mazo.',
    crumbsHtml: `<p class="crumb"><a data-home href="/">Inicio</a> · <a href="/significados">Significados</a> · Tarot</p>`,
    extra: `<p>La otra baraja, la corta, está en <a href="/significados/baraja-gitana">significado de la Baraja Gitana</a>. Si la duda es de pareja, también está el <a href="/tarot-del-amor-gratis">tarot del amor gratis</a>.</p>`,
    items: tarotItems,
    search: 'tarot',
    deck: 'tarot',
    sections: [
      { heading: 'Arcanos mayores', note: 'Del Loco al Mundo, los 22 temas grandes.', items: tarotItems.filter((item) => item.group === 'major') },
      { heading: 'Bastos', note: 'Fuego, ganas, deseo y lo que empiezas.', items: tarotItems.filter((item) => item.group === 'wands') },
      { heading: 'Copas', note: 'Agua, cariño, intimidad y lo que el corazón guarda.', items: tarotItems.filter((item) => item.group === 'cups') },
      { heading: 'Espadas', note: 'Aire, pensamiento, la plática difícil y la verdad.', items: tarotItems.filter((item) => item.group === 'swords') },
      { heading: 'Oros', note: 'Tierra, trabajo, cuerpo y lo que se construye despacio.', items: tarotItems.filter((item) => item.group === 'pentacles') },
    ],
  });

  renderIndex({
    rel: '',
    h1: 'Significado de las cartas',
    title: 'Significado de las cartas de Tarot y Baraja Gitana | Doña Lupe',
    description: HUB_BLURBS.index,
    intro:
      'Si llegaste buscando qué quiere decir una carta, siéntate. Aquí tengo una página por cada carta que uso: las 78 del Tarot y las 36 de la Baraja Gitana. No es un diccionario frío. Es como te lo platicaría en la mesa, con el café todavía caliente, sin prometerte el final. Escoge la baraja. Cuando ya quieras tu propia tirada, la lectura gratis está en el botón.',
    crumbsHtml: `<p class="crumb"><a data-home href="/">Inicio</a> · Significados</p>`,
    extra: `<ul class="plain">
<li><a href="/tarot-gratis">Tarot gratis: carta del día y una pregunta</a></li>
<li><a href="/tarot-del-amor-gratis">Tarot del amor gratis</a></li>
<li><a href="/combinaciones-baraja-gitana">Combinaciones de la Baraja Gitana</a></li>
<li><a href="/baraja-gitana-36-cartas">Baraja Gitana de 36 cartas, no de 48</a></li>
<li><a href="/significados/tarot">Tarot, 78 cartas</a></li>
<li><a href="/significados/baraja-gitana">Baraja Gitana, 36 cartas</a></li>
</ul>
<h2>Todas las cartas</h2>`,
    items: [
      ...tarotItems.map((item) => ({ ...item, label: `${item.label} (Tarot)` })),
      ...gitanaItems.map((item) => ({ ...item, label: `${item.label} (Baraja Gitana)` })),
    ],
    search: 'todas',
    deck: 'tarot',
  });

  renderTarotGratis();
  renderCombinaciones(gitana);
  renderTarotAmor();
  renderBaraja36();

  const urls = [
    ...baseSitemapUrls(),
    [`${SITE}/tarot-gratis`, CONTENT_DATE],
    [`${SITE}/tarot-del-amor-gratis`, CONTENT_DATE],
    [`${SITE}/combinaciones-baraja-gitana`, CONTENT_DATE],
    [`${SITE}/baraja-gitana-36-cartas`, CONTENT_DATE],
    [`${SITE}/significados`, CONTENT_DATE],
    [`${SITE}/significados/tarot`, CONTENT_DATE],
    [`${SITE}/significados/baraja-gitana`, CONTENT_DATE],
    ...tarot.map((key) => [`${SITE}${cardPath(key)}`, CONTENT_DATE]),
    ...gitana.map((key) => [`${SITE}${cardPath(key)}`, CONTENT_DATE]),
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
  writeFileSync(join(STATIC, 'sitemap.xml'), xml);

  const pages = gitana.length + tarot.length + 3;
  console.log(`wrote ${pages} significados pages (${gitana.length} baraja gitana, ${tarot.length} tarot, 3 indexes)`);
  console.log('wrote /combinaciones-baraja-gitana, /tarot-del-amor-gratis, and /baraja-gitana-36-cartas');
  console.log(`sitemap urls: ${urls.length}`);
  console.log('sample', cardPath('major_00'), cardPath('cigano_01'));
}

main();
