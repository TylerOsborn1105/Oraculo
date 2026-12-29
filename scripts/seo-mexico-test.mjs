// Mexico technical SEO invariants: real 404 routing, legal heads, crawlable home copy.
// Run: node scripts/seo-mexico-test.mjs
import { readFileSync } from 'node:fs';

function read(path) {
  return readFileSync(path, 'utf8');
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const vercel = JSON.parse(read('vercel.json'));
const home = read('markets/es-MX/static/index.html');
const notFound = read('markets/es-MX/static/404.html');
const sitemap = read('markets/es-MX/static/sitemap.xml');
const robots = read('markets/es-MX/static/robots.txt');
const brazilHome = read('public/index.html');
const brazil404 = read('public/404.html');
const build = read('scripts/build-web.mjs');

if (vercel.trailingSlash !== false) fail('trailingSlash must be false so SEO URLs drop the final slash');

const catchAll = vercel.rewrites.find((rule) => String(rule.source).includes('?!_expo'));
if (catchAll) fail('SPA catch-all rewrite must stay removed so unknown Doña Lupe URLs return 404');

const spa = ['/onboarding', '/goal', '/ask', '/diary', '/paywall', '/settings', '/arcanos', '/special', '/special/:path*', '/prediccion-2027', '/lectura-2027', '/carta-2027', '/carta-de-2027'];
for (const source of spa) {
  if (!vercel.rewrites.some((rule) => rule.source === source && rule.destination === '/index.html')) {
    fail(`Mexico SPA route ${source} must rewrite to /index.html`);
  }
}

for (const host of ['donalupe-five.vercel.app', 'donalupe.vercel.app']) {
  const rootRedirect = vercel.redirects.find((rule) => rule.source === '/' && rule.has?.some((item) => item.value === host));
  if (!rootRedirect || rootRedirect.destination !== 'https://donalupe.app/' || rootRedirect.permanent !== true) {
    fail(`${host}/ must 308 to https://donalupe.app/`);
  }
}

for (const [from, to] of [
  ['/privacidad', '/privacidad.html'],
  ['/terminos', '/terminos.html'],
  ['/creadores', '/creadores.html'],
  ['/terminos-creadores', '/terminos-creadores.html'],
  ['/terminos-creadores-us', '/terminos-creadores-us.html'],
]) {
  if (vercel.rewrites.some((item) => item.source === from)) fail(`${from} must not stay a 200 rewrite`);
  const rule = vercel.redirects.find((item) => item.source === from && item.has?.some((entry) => String(entry.value).includes('donalupe')));
  if (!rule || rule.destination !== to || rule.permanent !== true) fail(`${from} must 308 to ${to} on Doña Lupe hosts`);
}

if (!notFound.includes('noindex') || !notFound.includes('lang="es-MX"')) fail('404.html must be noindex es-MX');
if (!notFound.includes('href="/"') || !notFound.includes('href="/tarot-gratis"') || !notFound.includes('href="/significados"')) {
  fail('404.html must link home, tarot-gratis, and significados');
}
if (notFound.includes('Dona Cida') || notFound.includes('Essa página não existe')) fail('Mexico 404.html must stay Doña Lupe');
if (brazil404.includes('Doña Lupe') || brazil404.includes('Esta página no existe')) fail('Brazil 404.html must stay Dona Cida');

for (const href of ['/tarot-gratis', '/significados', '/significados/tarot', '/significados/baraja-gitana', '/privacidad.html', '/terminos.html', '/creadores.html']) {
  if (!home.includes(`href="${href}"`)) fail(`homepage crawl fallback missing ${href}`);
}
if (!home.includes('Tarot y Baraja Gitana') || !home.includes('inteligencia artificial') || !home.includes('18 años')) {
  fail('homepage crawl fallback must introduce Doña Lupe, AI readings, and 18+');
}
if (home.includes('name="description"')) {
  fail('homepage source must leave the meta description to the Expo export so it is not duplicated');
}
if (home.includes('Dona Cida') || brazilHome.includes('Doña Lupe')) {
  fail('market homepages must not bleed brand names');
}

const legal = [
  ['markets/es-MX/static/terminos.html', 'https://donalupe.app/terminos.html'],
  ['markets/es-MX/static/privacidad.html', 'https://donalupe.app/privacidad.html'],
  ['markets/es-MX/static/creadores.html', 'https://donalupe.app/creadores.html'],
  ['markets/es-MX/static/terminos-creadores.html', 'https://donalupe.app/terminos-creadores.html'],
  ['markets/es-MX/static/terminos-creadores-us.html', 'https://donalupe.app/terminos-creadores-us.html'],
];
for (const [file, canonical] of legal) {
  const html = read(file);
  if (!html.includes(`rel="canonical" href="${canonical}"`)) fail(`${file} missing canonical`);
  if (!html.includes('name="description"')) fail(`${file} missing meta description`);
  if (!html.includes('property="og:title"') || !html.includes('property="og:description"') || !html.includes('property="og:url"') || !html.includes('property="og:type"')) {
    fail(`${file} missing Open Graph tags`);
  }
  if (!html.includes('href="/"') || !html.includes('href="/tarot-gratis"') || !html.includes('href="/significados"')) {
    fail(`${file} must link back to the app, tarot-gratis, and significados`);
  }
}

const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (locs.length !== 127) fail(`Mexico sitemap must keep 127 URLs, found ${locs.length}`);
if (new Set(locs).size !== 127) fail('Mexico sitemap URLs must stay unique');
for (const loc of [
  'https://donalupe.app/tarot-del-amor-gratis',
  'https://donalupe.app/combinaciones-baraja-gitana',
  'https://donalupe.app/baraja-gitana-36-cartas',
]) {
  if (!locs.includes(loc)) fail(`Mexico sitemap missing ${loc}`);
}
if (!sitemap.includes('<lastmod>2026-12-24</lastmod>')) fail('sitemap lastmod was not refreshed');
for (const loc of [
  'https://donalupe.app/',
  'https://donalupe.app/privacidad.html',
  'https://donalupe.app/creadores.html',
  'https://donalupe.app/terminos-creadores.html',
  'https://donalupe.app/terminos-creadores-us.html',
]) {
  const block = sitemap.split('<url>').find((part) => part.includes(`<loc>${loc}</loc>`));
  if (!block?.includes('<lastmod>2026-12-24</lastmod>')) fail(`${loc} lastmod must be 2026-12-24`);
}
const termsLoc = sitemap.split('<url>').find((part) => part.includes('<loc>https://donalupe.app/terminos.html</loc>'));
if (!termsLoc?.includes('<lastmod>2026-12-29</lastmod>')) fail('terminos.html lastmod must be 2026-12-29 after the grandfathering sentence');

if (!robots.includes('Sitemap: https://donalupe.app/sitemap.xml')) fail('robots.txt sitemap missing');
if (build.includes("'og-donacida.jpg', '404.html'")) fail('es-MX build must keep Mexico 404.html in dist');
if (!build.includes('assertDistMexicoSeo')) fail('es-MX build must assert the Spanish 404 page');

console.log('seo-mexico-test: ok');
