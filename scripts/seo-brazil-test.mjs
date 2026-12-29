// Brazil technical SEO invariants: real 404 routing, legal heads, crawlable home copy.
// Run: node scripts/seo-brazil-test.mjs
import { readFileSync } from 'node:fs';

function read(path) {
  return readFileSync(path, 'utf8');
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const vercel = JSON.parse(read('vercel.json'));
const home = read('public/index.html');
const notFound = read('public/404.html');
const sitemap = read('public/sitemap.xml');
const robots = read('public/robots.txt');
const mxHome = read('markets/es-MX/static/index.html');

if (vercel.trailingSlash !== false) fail('trailingSlash must be false so SEO URLs drop the final slash');

const catchAll = vercel.rewrites.find((rule) => String(rule.source).includes('?!_expo'));
if (catchAll) fail('SPA catch-all rewrite must stay removed so unknown URLs return 404');

const spa = ['/onboarding', '/goal', '/ask', '/diary', '/paywall', '/settings', '/arcanos', '/special/:path*', '/previsao-2027', '/carta-2027'];
for (const source of spa) {
  if (!vercel.rewrites.some((rule) => rule.source === source && rule.destination === '/index.html')) {
    fail(`Brazil SPA route ${source} must rewrite to /index.html`);
  }
}

const rootRedirect = vercel.redirects.find((rule) => rule.source === '/' && rule.has?.some((item) => item.value === 'donacida.vercel.app'));
if (!rootRedirect || rootRedirect.destination !== 'https://donacida.app/' || rootRedirect.permanent !== true) {
  fail('donacida.vercel.app/ must 308 to https://donacida.app/');
}

for (const [from, to] of [
  ['/privacidade', '/privacidade.html'],
  ['/termos', '/termos.html'],
  ['/criadores', '/criadores.html'],
  ['/termos-criadores', '/termos-criadores.html'],
]) {
  const rule = vercel.redirects.find((item) => item.source === from);
  if (!rule || rule.destination !== to || rule.permanent !== true) fail(`${from} must redirect to ${to}`);
}

if (!notFound.includes('noindex') || !notFound.includes('lang="pt-BR"')) fail('404.html must be noindex pt-BR');
if (!notFound.includes('href="/"') || !notFound.includes('href="/tarot-gratis"') || !notFound.includes('href="/significado"')) {
  fail('404.html must link home, tarot-gratis, and significado');
}

for (const href of ['/tarot-gratis', '/significado', '/significado/tarot', '/significado/cigano', '/privacidade.html', '/termos.html']) {
  if (!home.includes(`href="${href}"`)) fail(`homepage crawl fallback missing ${href}`);
}
if (!home.includes('Tarot e Baralho Cigano') || !home.includes('inteligência artificial') || !home.includes('18 anos')) {
  fail('homepage crawl fallback must introduce Dona Cida, AI readings, and 18+');
}
if (home.includes('name="description"')) {
  fail('homepage source must leave the meta description to the Expo export so it is not duplicated');
}
if (mxHome.includes('Dona Cida') || mxHome.includes('href="/significado"')) {
  fail('Mexico homepage must stay Doña Lupe');
}

const legal = [
  ['public/termos.html', 'https://donacida.app/termos.html'],
  ['public/privacidade.html', 'https://donacida.app/privacidade.html'],
  ['public/criadores.html', 'https://donacida.app/criadores.html'],
  ['public/termos-criadores.html', 'https://donacida.app/termos-criadores.html'],
];
for (const [file, canonical] of legal) {
  const html = read(file);
  if (!html.includes(`rel="canonical" href="${canonical}"`)) fail(`${file} missing canonical`);
  if (!html.includes('name="description"')) fail(`${file} missing meta description`);
  if (!html.includes('href="/"') || !html.includes('href="/tarot-gratis"') || !html.includes('href="/significado"')) {
    fail(`${file} must link back to the app, tarot-gratis, and significado`);
  }
}

const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (locs.length !== 125) fail(`Brazil sitemap must keep 125 URLs, found ${locs.length}`);
if (!sitemap.includes('https://donacida.app/combinacoes-baralho-cigano')) fail('sitemap missing combinacoes-baralho-cigano');
if (!sitemap.includes('https://donacida.app/tarot-do-amor-gratis')) fail('sitemap missing tarot-do-amor-gratis');
if (!sitemap.includes('<lastmod>2026-12-24</lastmod>')) fail('sitemap lastmod was not refreshed');
for (const loc of [
  'https://donacida.app/',
  'https://donacida.app/termos.html',
  'https://donacida.app/privacidade.html',
  'https://donacida.app/criadores.html',
  'https://donacida.app/termos-criadores.html',
]) {
  const block = sitemap.split('<url>').find((part) => part.includes(`<loc>${loc}</loc>`));
  if (!block?.includes('<lastmod>2026-12-24</lastmod>')) fail(`${loc} lastmod must be 2026-12-24`);
}

if (!robots.includes('Sitemap: https://donacida.app/sitemap.xml')) fail('robots.txt sitemap missing');

console.log('seo-brazil-test: ok');
