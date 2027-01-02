// Offline fallback isolation and repeat-open app-file caching for both markets.
// Run: node scripts/offline-fallback-test.mjs
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

function read(path) {
  return readFileSync(path, 'utf8');
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

function hash(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function assertOfflinePage(html, label, expected) {
  if (!html.includes(`lang="${expected.lang}"`)) fail(`${label} offline page lang must be ${expected.lang}`);
  if (!html.includes(expected.name)) fail(`${label} offline page must name ${expected.name}`);
  if (html.includes(expected.otherName)) fail(`${label} offline page must not name ${expected.otherName}`);
  if (!html.includes(expected.retry)) fail(`${label} offline page must offer ${expected.retry}`);
  if (!html.includes(expected.voice)) fail(`${label} offline page must keep ${expected.name}'s voice`);
  if (!html.includes('#F3EBDD') || !html.includes('#7E2A26')) fail(`${label} offline page must keep the paper and oxblood palette`);
  if (!html.includes('Palatino') || !html.includes('Georgia')) fail(`${label} offline page must fall back to system serif fonts`);
  if (!html.includes('src="/boot-portrait.webp"')) fail(`${label} offline page must use the market portrait`);
  if (!html.includes('margin: 0 auto 10px') || !html.includes('margin: 18px auto 0')) {
    fail(`${label} offline kicker and footnote must stay horizontally centered`);
  }
  if (!html.includes("location.reload()")) fail(`${label} offline page must reload on retry`);
  if (!html.includes("addEventListener('online'")) fail(`${label} offline page must reload when the connection returns`);
  if (html.includes('mija') || html.includes('mijo')) fail(`${label} offline page must not use mija/mijo`);
  if (/fonts\.googleapis|supabase|stripe/i.test(html)) fail(`${label} offline page must not depend on third-party network calls`);
}

function assertServiceWorker(sw, label, expected) {
  if (!sw.includes("const PRECACHE = [OFFLINE_URL, '/boot-portrait.webp', '/paper.png']")) {
    fail(`${label} SW must precache the offline page, portrait, and paper grain`);
  }
  if (!sw.includes('cache.addAll(PRECACHE)')) fail(`${label} SW must precache on install`);
  if (!sw.includes('self.skipWaiting()')) fail(`${label} SW must skipWaiting on install`);
  if (!sw.includes('self.clients.claim()')) fail(`${label} SW must claim clients on activate`);
  if (!sw.includes("const CACHE = CACHE_PREFIX + 'v9'")) fail(`${label} SW must bump the cache so installed clients pick up the safer offline fallback`);
  if (!sw.includes('key.startsWith(CACHE_PREFIX)')) fail(`${label} SW must clean old offline caches on activate`);
  if (!sw.includes('async function migrateOldCaches()')) fail(`${label} SW must copy older caches forward before deleting them`);
  if (!sw.includes('If the old cache cannot be read, keep it.')) fail(`${label} SW must keep an old cache when migration cannot finish`);
  if (!sw.includes('if (!copiedAll) continue;')) fail(`${label} SW must delete an old cache only after every entry is copied`);
  if (sw.includes("CACHE_PREFIX + 'v1'") || sw.includes("CACHE_PREFIX + 'v2'") || sw.includes("CACHE_PREFIX + 'v3'") || sw.includes("CACHE_PREFIX + 'v4'") || sw.includes("CACHE_PREFIX + 'v5'") || sw.includes("CACHE_PREFIX + 'v6'") || sw.includes("CACHE_PREFIX + 'v7'") || sw.includes("CACHE_PREFIX + 'v8'")) {
    fail(`${label} SW must not keep a previous cache name`);
  }
  if (!sw.includes("request.mode === 'navigate'")) fail(`${label} SW must treat navigations separately`);
  if (!sw.includes('fetch(request)') || !sw.includes('async function offlineNavigation(request)')) {
    fail(`${label} SW must stay network-first for navigations and keep the offline page fallback`);
  }
  if (!sw.includes('await matchCurrentThenNewest(OFFLINE_URL)')) {
    fail(`${label} SW must await the offline page lookup instead of returning a Promise`);
  }
  if (!sw.includes('await migrateOldCaches();')) fail(`${label} SW must retry migration after a successful online navigation`);
  if (!sw.includes('async function matchCurrentThenNewest(key)')) fail(`${label} SW must prefer the current cache, then the newest saved app`);
  if (!sw.includes('A saved copy is only used when the network is gone')) {
    fail(`${label} SW must not serve a stale cached page while the network is available`);
  }
  if (!sw.includes('function navigationCacheKey(url)')) fail(`${label} SW must cache pages without tracking query strings`);
  if (!sw.includes('HASHED_APP_FILE')) fail(`${label} SW must cache hashed app files, images, and fonts`);
  if (sw.includes('/fonts/NOTICE.txt')) fail(`${label} SW must not special-case or cache-first the unhashed font notice`);
  if (!sw.includes('async function cacheFirst(request)')) fail(`${label} SW must reuse saved app files on later opens`);
  if (!sw.includes('A full or blocked cache must not break a successful download')) {
    fail(`${label} SW must return a successful download even if saving it fails`);
  }
  if (!sw.includes('including lazy chunks')) fail(`${label} SW must save hashed files when they are fetched`);
  if (!sw.includes('async function pruneStaleAppFiles(html, staleKeys)')) fail(`${label} SW must drop hashed files from a previous deploy`);
  if (!sw.includes('Files saved for the version now loading are left alone')) {
    fail(`${label} SW cleanup must not delete hashed files for the version now loading`);
  }
  if (!sw.includes('async function snapshotHashedKeys()')) fail(`${label} SW must snapshot hashed files before a navigation finishes`);
  if (!sw.includes('async function hashedFileStillExists(path)')) fail(`${label} SW must keep unchanged hashed files that still exist`);
  if (!sw.includes('function isGoneStatus(status)') || !sw.includes('status === 404 || status === 410')) {
    fail(`${label} SW must delete a cached hashed file only on HTTP 404 or 410`);
  }
  if (!sw.includes('Network errors, 429, 5xx, and other unexpected statuses must keep the cached file')) {
    fail(`${label} SW must keep cached files when the existence check is inconclusive`);
  }
  if (!sw.includes("data.type !== 'CACHE_URLS'")) fail(`${label} SW must accept hashed file URLs from the page`);
  if (/supabase|stripe/.test(sw)) fail(`${label} SW must not cache API hosts`);
  if (!sw.includes("addEventListener('push'") || !sw.includes("addEventListener('notificationclick'")) {
    fail(`${label} SW must keep the web push handlers`);
  }
  if (!sw.includes(expected.pushTitle) || !sw.includes(expected.pushTag)) {
    fail(`${label} SW push copy must stay market-specific`);
  }
}

const brOffline = read('public/offline.html');
const mxOffline = read('markets/es-MX/static/offline.html');
const brSw = read('public/sw.js');
const mxSw = read('markets/es-MX/static/sw.js');
const vercel = read('vercel.json');
const build = read('scripts/build-web.mjs');
const layout = read('src/app/_layout.tsx');
const pt = read('src/markets/pt-BR/index.ts');
const es = read('src/markets/es-MX/index.ts');

if (!existsSync('public/boot-portrait.webp') || !existsSync('markets/es-MX/static/boot-portrait.webp')) {
  fail('both markets need a boot portrait for the offline page');
}
if (hash('public/boot-portrait.webp') === hash('markets/es-MX/static/boot-portrait.webp')) {
  fail('Brazil and Mexico offline portraits must stay market-specific');
}

assertOfflinePage(brOffline, 'Brazil', {
  lang: 'pt-BR',
  name: 'Dona Cida',
  otherName: 'Doña Lupe',
  retry: 'Tentar de novo',
  voice: 'meu bem',
});
assertOfflinePage(mxOffline, 'Mexico', {
  lang: 'es-MX',
  name: 'Doña Lupe',
  otherName: 'Dona Cida',
  retry: 'Intentar de nuevo',
  voice: 'corazón',
});

assertServiceWorker(brSw, 'Brazil', { pushTitle: "data.title || 'Dona Cida'", pushTag: "dona-cida" });
assertServiceWorker(mxSw, 'Mexico', { pushTitle: "data.title || 'Doña Lupe'", pushTag: "dona-lupe" });

if (brSw.includes('Doña Lupe') || mxSw.includes('Dona Cida')) fail('service worker push titles must stay isolated');
const pwa = read('src/lib/pwa.ts');
if (!pwa.includes("type: 'CACHE_URLS'")) fail('web client must persist first-open app files into the service worker cache');
if (!pwa.includes('hashedAppFile')) fail('web client must persist hashed app files, images, and fonts');
if (!pwa.includes('PerformanceObserver')) fail('web client must persist lazy app files as they load');
if (JSON.parse(vercel).rewrites.some((rule) => String(rule.source).includes('offline'))) {
  fail('SPA rewrite must serve /offline.html as a static file');
}
if (!build.includes('markets/es-MX/static')) fail('Mexico build must keep overlaying its own static files');
if (!build.includes('assertDistOffline')) fail('web build must assert each market ships its own offline page');
if (!build.includes('writeFileSync(dest, item.data)')) fail('Mexico overlay must restore the Brazil public files from the pre-build snapshot');
if (!layout.includes('export function ErrorBoundary')) fail('root layout must catch failed async route chunks');
if (!pt.includes("retry: 'Tentar de novo'")) fail('pt-BR retry label missing');
if (!es.includes("retry: 'Intentar de nuevo'")) fail('es-MX retry label missing');
if (es.includes('mija') || es.includes('mijo')) fail('es-MX UI copy must not use mija/mijo');

console.log('offline-fallback-test: ok');
