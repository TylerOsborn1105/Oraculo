// Home-screen install gating, Android Chrome handoff, and maskable icons for both markets.
// Run: node scripts/pwa-install-test.mjs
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

function chromeIntentUrl(pageUrl) {
  const u = new URL(pageUrl);
  const scheme = u.protocol === 'http:' ? 'http' : 'https';
  const hostPath = `${u.host}${u.pathname}${u.search}${u.hash}`;
  return `intent://${hostPath}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(u.toString())};end`;
}

const home = read('src/app/index.tsx');
const banners = read('src/components/Banners.tsx');
const pwa = read('src/lib/pwa.ts');
const gate = read('src/lib/installGate.ts');
const pt = read('src/markets/pt-BR/index.ts');
const es = read('src/markets/es-MX/index.ts');
const vercel = read('vercel.json');
const build = read('scripts/build-web.mjs');
const brManifest = JSON.parse(read('public/manifest.json'));
const mxManifest = JSON.parse(read('markets/es-MX/static/manifest.json'));

if (!home.includes('<InstallBanner ready=')) fail('home must tell the install banner when a reading is done');
if (!home.includes('revealed')) fail('home must treat a flipped daily card as a completed reading');
if (!banners.includes('hasCompletedReading')) fail('install banner must wait for a completed reading');
if (!banners.includes('ready || hadReading')) fail('install banner must stay hidden until a reading exists');
if (!banners.includes('installSnoozed')) fail('install banner must keep the 3-day dismiss snooze');
if (!gate.includes('feedback_readings_v1')) fail('reading gate must read the persisted reading count');
if (!gate.includes('badge_primeira_tiragem_v1') && !gate.includes('FIRST_DRAW_BADGE_KEY')) {
  fail('reading gate must count the first daily card');
}
if (!gate.includes('ritual_cache_v1')) fail('reading gate must count a cached ritual for returning visitors');
if (!gate.includes('catch')) fail('reading gate must tolerate unavailable storage');

if (!pwa.includes('com.android.chrome')) fail('Chrome handoff must target the Chrome package');
if (!pwa.includes('scheme=${scheme}')) fail('Chrome handoff must set the https scheme');
if (!pwa.includes('S.browser_fallback_url')) fail('Chrome handoff must include a fallback URL');
if (!pwa.includes("q.set('t', transfer)")) fail('handoff URL must keep the transfer token');
if (!pwa.includes('creatorRef')) fail('handoff URL must keep the creator code');
if (!pwa.includes('applyAcqHandoffParams')) fail('handoff URL must keep the first-touch marketing source');
if (!pwa.includes("q.delete('fbclid')")) fail('handoff URL must not copy a real Facebook click id');
if (!banners.includes('installHandoffUrl(transfer)')) fail('copy and Chrome buttons must share the attributed URL');
if (!banners.includes('isAndroid()')) fail('Chrome button must be Android-only');
if (!banners.includes('t.openInChrome')) fail('in-app sheet must show the Chrome button');
if (banners.indexOf('t.openInChrome') > banners.indexOf('t.copyLink')) {
  fail('Chrome button must sit above the copy-link fallback');
}

if (!pt.includes("openInChrome: 'Abrir no Chrome'")) fail('pt-BR Chrome button copy missing');
if (!es.includes("openInChrome: 'Abrir en Chrome'")) fail('es-MX Chrome button copy missing');
if (es.includes('mija') || es.includes('mijo')) fail('es-MX UI copy must not use mija/mijo');

function assertManifest(manifest, label) {
  const icons = manifest.icons ?? [];
  if (!icons.some((i) => i.src === '/icon-192.png' && i.purpose === 'any')) fail(`${label} needs any icon-192`);
  if (!icons.some((i) => i.src === '/icon-512.png' && i.purpose === 'any')) fail(`${label} needs any icon-512`);
  if (!icons.some((i) => i.src === '/icon-192-maskable.png' && i.purpose === 'maskable')) fail(`${label} needs maskable icon-192`);
  if (!icons.some((i) => i.src === '/icon-512-maskable.png' && i.purpose === 'maskable')) fail(`${label} needs maskable icon-512`);
  if (icons.some((i) => String(i.purpose).includes('any') && String(i.purpose).includes('maskable'))) {
    fail(`${label} must not mark one file as both any and maskable`);
  }
}

assertManifest(brManifest, 'Brazil');
assertManifest(mxManifest, 'Mexico');

for (const path of [
  'public/icon-192-maskable.png',
  'public/icon-512-maskable.png',
  'markets/es-MX/static/icon-192-maskable.png',
  'markets/es-MX/static/icon-512-maskable.png',
]) {
  if (!existsSync(path)) fail(`missing ${path}`);
}

if (hash('public/icon-512-maskable.png') === hash('markets/es-MX/static/icon-512-maskable.png')) {
  fail('Brazil and Mexico maskable icons must stay market-specific');
}
if (hash('public/icon-512-maskable.png') === hash('public/icon-512.png')) {
  fail('Brazil maskable icon must not reuse the bordered any icon');
}

if (JSON.parse(vercel).rewrites.some((rule) => String(rule.source).includes('icon'))) {
  fail('SPA rewrites must keep serving static icon files');
}
if (!build.includes('icon-512-maskable.png')) fail('web build must assert the maskable icons landed in dist');
if (!build.includes('markets/es-MX/static')) fail('Mexico build must keep overlaying its own static files');

const sample = chromeIntentUrl('https://donacida.app/?c=maria&t=ABCD-EFGH');
if (!sample.startsWith('intent://donacida.app/?c=maria&t=ABCD-EFGH#')) fail('intent URI must keep c and t');
if (!sample.includes('scheme=https')) fail('intent URI must use https');
if (!sample.includes('package=com.android.chrome')) fail('intent URI must open Chrome');
if (!sample.includes(encodeURIComponent('https://donacida.app/?c=maria&t=ABCD-EFGH'))) {
  fail('intent URI must fall back to the same https URL');
}

console.log('pwa-install-test: ok');
