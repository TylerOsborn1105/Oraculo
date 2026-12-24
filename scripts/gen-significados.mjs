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

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = join(ROOT, 'markets/es-MX/static');
const OUT = join(STATIC, 'significados');
const SITE = 'https://donalupe.app';
const CONTENT_DATE = '2026-12-10';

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
    const h1 = gitana
      ? `Significado de la carta ${name} en la Baraja Gitana`
      : `Significado de la carta ${name} en el Tarot`;
    const title = `${h1} | Doña Lupe`;
    if (titles.has(title)) errors.push(`duplicate title ${key}`);
    titles.set(title, key);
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
html { background: #F3EBDD; }
body { font-family: "EB Garamond", Georgia, serif; font-size: 19px; max-width: 680px; margin: 0 auto; padding: 28px 22px 72px; line-height: 1.6; color: #211B17; background: #F3EBDD; }
h1, h2, h3 { font-family: "IM Fell English", Georgia, serif; font-weight: normal; line-height: 1.25; }
h1 { font-size: 2rem; margin: 0.2rem 0 0.6rem; }
h2 { font-size: 1.35rem; margin: 2rem 0 0.4rem; color: #7E2A26; }
h3 { font-size: 1.15rem; margin: 1.2rem 0 0.2rem; }
p { margin: 0.55rem 0; }
a { color: #7E2A26; }
.skip { position: absolute; left: -999px; top: 0; background: #F3EBDD; padding: 8px 12px; }
.skip:focus { left: 12px; top: 12px; z-index: 2; }
.brand { font-family: "IM Fell English", Georgia, serif; font-size: 1.35rem; margin: 0; }
.brand a { color: #7E2A26; text-decoration: none; }
.crumb { font-style: italic; color: #5A4E44; margin: 0.15rem 0 0; font-size: 0.95rem; }
.crumb a { color: #5A4E44; }
figure.card { margin: 1rem 0 0.2rem; }
figure.card img { width: 168px; height: auto; display: block; border: 1px solid #211B17; box-shadow: 0 0 0 4px #F3EBDD, 0 0 0 5px #211B17; background: #E9DDC8; }
figcaption { font-style: italic; color: #5A4E44; font-size: 0.95rem; margin-top: 0.55rem; }
.cta { display: block; text-align: center; background: #7E2A26; color: #F3EBDD; text-decoration: none; padding: 14px 18px; margin: 1.6rem 0 0.4rem; font-family: "IM Fell English", Georgia, serif; font-size: 1.28rem; line-height: 1.3; }
.cta:hover, .cta:focus { background: #5E1E1B; }
.pager { display: flex; justify-content: space-between; gap: 16px; margin-top: 1.4rem; font-size: 1.05rem; }
.pager a { text-decoration: none; }
.pager a:hover { text-decoration: underline; }
.note { border: 1px solid #211B17; outline: 1px solid #211B17; outline-offset: 3px; padding: 14px 18px; margin-top: 2.2rem; font-style: italic; }
.meta { font-style: italic; color: #5A4E44; }
ul.cards, ul.plain { padding: 0; margin: 0.4rem 0 0; list-style: none; }
ul.cards li { border-bottom: 1px solid #D8C7A8; }
ul.cards a { display: flex; gap: 14px; align-items: baseline; padding: 9px 0; color: #211B17; text-decoration: none; }
ul.cards a:hover, ul.cards a:focus { color: #7E2A26; }
ul.cards .n { font-variant-numeric: tabular-nums; min-width: 1.6rem; color: #7E2A26; font-family: "IM Fell English", Georgia, serif; }
.lead { font-size: 1.12rem; }
@media (max-width: 420px) {
  body { padding: 22px 16px 64px; font-size: 18.5px; }
  h1 { font-size: 1.72rem; }
}
`.trim();

function shell({ title, description, canonical, image, imageAlt, jsonLd, body, ogType }) {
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
  document.querySelectorAll('a[href^="/significados"], a[href^="/tarot-gratis"]').forEach(function (a) {
    var href = a.getAttribute('href').split('?')[0];
    a.setAttribute('href', href + q);
  });
})();
</script>
</body>
</html>
`;
}

function footer() {
  return `<p class="note">Doña Lupe es un personaje de ficción. Las lecturas las escribe una inteligencia artificial. Solo para mayores de 18 años y para entretenerte. No sustituyen orientación médica, legal, financiera ni psicológica, y no prometen salud, dinero ni un resultado.</p>
<p class="meta"><a data-home href="/">Abrir la app</a> · <a href="/tarot-gratis">Tarot gratis</a> · <a href="/terminos.html">Términos</a> · <a href="/privacidad.html">Privacidad</a></p>`;
}

function cta() {
  return `<a class="cta" data-home href="/">Échate una lectura gratis con Doña Lupe</a>`;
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
  const h1 = gitana
    ? `Significado de la carta ${name} en la Baraja Gitana`
    : `Significado de la carta ${name} en el Tarot`;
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

  const faqs = copy.faqs
    .map((f) => `<h3>${esc(f.q)}</h3>\n<p>${esc(f.a)}</p>`)
    .join('\n');

  const pager = `<nav class="pager" aria-label="Cartas vecinas">
${prev ? `<a href="${cardPath(prev)}">← ${esc(NAMES[prev])}</a>` : '<span></span>'}
<a href="${deckHref}">Índice</a>
${next ? `<a href="${cardPath(next)}">${esc(NAMES[next])} →</a>` : '<span></span>'}
</nav>`;

  const body = `${crumbs(deckLabel, deckHref, name)}
<h1>${esc(h1)}</h1>
<figure class="card">
  <img src="${img}" width="${w}" height="${h}" alt="${esc(alt)}">
  <figcaption>${esc(alt)}</figcaption>
</figure>
<p class="lead">${esc(copy.intro)}</p>
<h2>Significado general</h2>
<p>${esc(copy.geral)}</p>
<h2>En el amor</h2>
<p>${esc(copy.amor)}</p>
<h2>En el trabajo</h2>
<p>${esc(copy.trabajo)}</p>
<h2>Consejo</h2>
<p>${esc(copy.consejo)}</p>
${middle}
<h2>Preguntas frecuentes</h2>
${faqs}
${cta()}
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

function cardList(items) {
  const list = items
    .map((item) => `<li><a href="${item.href}"><span class="n">${esc(item.n)}</span><span>${esc(item.label)}</span></a></li>`)
    .join('\n');
  return `<ul class="cards">\n${list}\n</ul>`;
}

function renderIndex({ rel, h1, title, description, intro, extra, items, sections, crumbsHtml }) {
  const canonical = `${SITE}/significados/${rel}`.replace(/\/$/, '');
  const lists = sections
    ? sections
        .map((section) => `<h2>${esc(section.heading)}</h2>\n${section.note ? `<p class="meta">${esc(section.note)}</p>` : ''}\n${cardList(section.items)}`)
        .join('\n')
    : cardList(items);
  const body = `${crumbsHtml || ''}
<h1>${esc(h1)}</h1>
<p class="lead">${esc(intro)}</p>
${extra || ''}
${lists}
${cta()}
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
          name: item.label,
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
  const keep = urls.filter(([loc]) => !loc.includes('/significados') && !loc.endsWith('/tarot-gratis'));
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
<h2>Preguntas frecuentes</h2>
<h3>${esc('¿Este tarot gratis predice lo que va a pasar?')}</h3>
<p>${esc(prose[7].replace(/^¿[^?]+\?\s*/, ''))}</p>
<h3>${esc('¿Qué es gratis de verdad, hoy?')}</h3>
<p>${esc(prose[8].replace(/^¿[^?]+\?\s*/, ''))}</p>
<h3>${esc('¿La carta del día es Baraja Gitana?')}</h3>
<p>${esc(prose[9].replace(/^¿[^?]+\?\s*/, ''))}</p>
<h3>${esc('¿Me sirve para saber si me van a pagar o si me voy a aliviar?')}</h3>
<p>${esc(prose[10].replace(/^¿[^?]+\?\s*/, ''))}</p>
${cta()}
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
      '@type': 'WebPage',
      name: h1,
      description,
      inLanguage: 'es-MX',
      url: canonical,
      isPartOf: { '@type': 'WebSite', name: 'Doña Lupe', url: SITE },
    },
    body,
  });
  const file = join(STATIC, 'tarot-gratis', 'index.html');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  console.log(`tarot-gratis words ${words}, description ${description.length} chars`);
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
  }));
  const tarotItems = tarot.map((key) => {
    const [suit, num] = key.split('_');
    return { href: cardPath(key), n: String(Number(num)), label: NAMES[key], group: suit };
  });

  renderIndex({
    rel: 'baraja-gitana',
    h1: 'Significado de las 36 cartas de la Baraja Gitana',
    title: 'Baraja Gitana: significado de las 36 cartas | Doña Lupe',
    description: HUB_BLURBS.gitana,
    intro:
      'La Baraja Gitana de mi mesa es de 36 cartas. En México las llamamos así: el Jinete, el Trébol, el Barco, la Casa, y de ahí hasta la Cruz. Son símbolos cortos, de conversación. Una sola carta ya alcanza para un recado. Dos juntas cambian la frase. En cada página te digo cómo la leo en el amor, en el trabajo y en el consejo, más tres combinaciones que veo seguido. Sirve para pensarlo. No sirve para sentenciar a nadie.',
    crumbsHtml: `<p class="crumb"><a data-home href="/">Inicio</a> · <a href="/significados">Significados</a> · Baraja Gitana</p>`,
    extra: `<p>Si buscabas el Tarot, el otro mazo está en <a href="/significados/tarot">significado de las cartas de Tarot</a>. Para tirar sin pagar, la <a href="/tarot-gratis">carta del día es gratis</a>.</p>`,
    items: gitanaItems,
  });

  renderIndex({
    rel: 'tarot',
    h1: 'Significado de las 78 cartas de Tarot',
    title: 'Tarot: significado de las 78 cartas | Doña Lupe',
    description: HUB_BLURBS.tarot,
    intro:
      'Este Tarot es el de 78: 22 arcanos mayores, del Loco al Mundo, y 56 menores repartidos en Bastos, Copas, Espadas y Oros. La carta al derecho enseña la energía que tiene camino. La invertida enseña el mismo dibujo cuando se traba, se exagera o hay que mirarlo de reojo. Invertida no quiere decir desgracia. Quiere decir que el símbolo pide otro trato. Aquí están todas, en el orden del mazo.',
    crumbsHtml: `<p class="crumb"><a data-home href="/">Inicio</a> · <a href="/significados">Significados</a> · Tarot</p>`,
    extra: `<p>La otra baraja, la corta, está en <a href="/significados/baraja-gitana">significado de la Baraja Gitana</a>. Si quieres echarlas, entra a <a href="/tarot-gratis">tarot gratis</a>.</p>`,
    items: tarotItems,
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
<li><a href="/significados/tarot">Tarot, 78 cartas</a></li>
<li><a href="/significados/baraja-gitana">Baraja Gitana, 36 cartas</a></li>
</ul>
<h2>Todas las cartas</h2>`,
    items: [
      ...tarotItems.map((item) => ({ ...item, label: `${item.label} (Tarot)` })),
      ...gitanaItems.map((item) => ({ ...item, label: `${item.label} (Baraja Gitana)` })),
    ],
  });

  renderTarotGratis();

  const urls = [
    ...baseSitemapUrls(),
    [`${SITE}/tarot-gratis`, CONTENT_DATE],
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
  console.log(`sitemap urls: ${urls.length}`);
  console.log('sample', cardPath('major_00'), cardPath('cigano_01'));
}

main();
