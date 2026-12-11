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

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'significado');
const SITE = 'https://donacida.app';
const CONTENT_DATE = '2026-12-09';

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

function shell({ title, description, canonical, image, imageAlt, jsonLd, body, ogType = 'article' }) {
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
  document.querySelectorAll('a[href^="/significado"], a[href^="/tarot-gratis"]').forEach(function (a) {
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
  return `<p class="note">As cartas são entretenimento e orientação espiritual. Não preveem o futuro e não substituem orientação médica, jurídica ou financeira.</p>
<p class="meta"><a data-home href="/">Abrir o app</a> · <a href="/tarot-gratis">Tarot grátis</a> · <a href="/termos.html">Termos</a> · <a href="/privacidade.html">Privacidade</a></p>`;
}

function cta() {
  return `<a class="cta" data-home href="/">Tire sua leitura grátis com a Dona Cida</a>`;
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
    ? `Carta ${numberOf(key)} — ${name} no Baralho Cigano: significado`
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

  const faqs = copy.faqs
    .map((f) => `<h3>${esc(f.q)}</h3>\n<p>${esc(f.a)}</p>`)
    .join('\n');

  const pager = `<nav class="pager" aria-label="Cartas vizinhas">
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
<h2>Significado geral</h2>
<p>${esc(copy.geral)}</p>
<h2>No amor</h2>
<p>${esc(copy.amor)}</p>
<h2>No trabalho</h2>
<p>${esc(copy.trabalho)}</p>
<h2>Conselho</h2>
<p>${esc(copy.conselho)}</p>
${combos}
<h2>Perguntas frequentes</h2>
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
  writePage(path.replace('/significado/', ''), html);
}

function cardList(items) {
  const list = items
    .map((item) => `<li><a href="${item.href}"><span class="n">${esc(item.n)}</span><span>${esc(item.label)}</span></a></li>`)
    .join('\n');
  return `<ul class="cards">\n${list}\n</ul>`;
}

function renderIndex({ rel, h1, title, description, intro, extra, items, sections, crumbsHtml }) {
  const canonical = `${SITE}/significado/${rel}`.replace(/\/$/, '');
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
    image: '/dona-cida.jpg',
    imageAlt: 'Retrato da Dona Cida',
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
<a class="cta" data-home href="/">Tire sua carta do dia grátis</a>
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
<a class="cta" data-home href="/">Tire sua carta do dia grátis com a Dona Cida</a>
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
  }));
  const tarotItems = tarot.map((key) => {
    const [suit, num] = key.split('_');
    const n = suit === 'major' ? String(Number(num)) : String(Number(num));
    return { href: cardPath(key), n, label: NAMES[key], group: suit };
  });

  renderIndex({
    rel: 'cigano',
    h1: 'Significado das 36 cartas do Baralho Cigano',
    title: 'Baralho Cigano: significado das 36 cartas | Dona Cida',
    description: 'Significado das 36 cartas do Baralho Cigano, carta por carta: amor, trabalho, conselho e combinações, no tom da Dona Cida.',
    intro: 'O Baralho Cigano que eu uso tem 36 cartas, as mesmas do Lenormand: símbolos curtos, quase de conversa. Cavaleiro é notícia, Casa é teto, Foice é corte. Sozinha, cada carta já diz uma coisa. Do lado de outra, ela muda de tom. Nestas páginas eu deixo o jeito que leio cada uma no amor, no trabalho e no conselho, com algumas combinações que aparecem muito na mesa. É conversa espiritual e entretenimento, não sentença.',
    crumbsHtml: `<p class="crumb"><a data-home href="/">Início</a> · <a href="/significado">Significados</a> · Baralho Cigano</p>`,
    extra: `<p>Se você veio pelo Tarot, o outro baralho está em <a href="/significado/tarot">significado das cartas de Tarot</a>.</p>`,
    items: ciganoItems,
  });

  renderIndex({
    rel: 'tarot',
    h1: 'Significado das 78 cartas de Tarot',
    title: 'Tarot: significado das 78 cartas | Dona Cida',
    description: 'Significado das 78 cartas de Tarot, arcanos maiores e menores, em pé e invertidas, no amor, no trabalho e no conselho da Dona Cida.',
    intro: 'O Tarot desta casa tem 78 cartas: 22 arcanos maiores e 56 menores, divididos em Paus, Copas, Espadas e Ouros. A carta em pé mostra a força que está chegando. A invertida mostra onde essa força trava, exagera ou pede outro ângulo. Não leio invertida como maldição. Leio como o mesmo símbolo, visto de lado. Abaixo estão todas, na ordem em que saem do maço.',
    crumbsHtml: `<p class="crumb"><a data-home href="/">Início</a> · <a href="/significado">Significados</a> · Tarot</p>`,
    extra: `<p>O outro baralho da casa, mais direto, está em <a href="/significado/cigano">significado do Baralho Cigano</a>.</p>`,
    items: tarotItems,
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
<li><a href="/significado/cigano">Baralho Cigano, 36 cartas</a></li>
<li><a href="/significado/tarot">Tarot, 78 cartas</a></li>
</ul>
<h2>Todas as cartas</h2>`,
    items: [
      ...ciganoItems.map((item) => ({ ...item, label: `${item.label} (Cigano)` })),
      ...tarotItems.map((item) => ({ ...item, n: item.n, label: `${item.label} (Tarot)` })),
    ],
  });

  renderTarotGratis(cigano, tarot);

  const urls = [
    ['https://donacida.app/', '2026-12-10'],
    ['https://donacida.app/termos.html', '2026-12-08'],
    ['https://donacida.app/privacidade.html', '2026-12-08'],
    ['https://donacida.app/criadores.html', '2026-12-09'],
    ['https://donacida.app/termos-criadores.html', '2026-12-10'],
    [`${SITE}/tarot-gratis`, '2026-12-10'],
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
  console.log(`sitemap urls: ${urls.length}`);
  console.log('sample', cardPath('cigano_01'), cardPath('major_00'));
}

main();
