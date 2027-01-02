// Web build used by Vercel (see vercel.json).
// Brazil: regenerate the Portuguese card pages, then export. Public files stay as committed.
// Mexico (EXPO_PUBLIC_FORCE_MARKET=es-MX): generate /significados into the overlay,
// copy markets/es-MX/static over public/ for this build only, export, drop the
// Portuguese /significado pages from dist, then put public/ back.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mx = process.env.EXPO_PUBLIC_FORCE_MARKET === 'es-MX';
const overlay = join(root, 'markets/es-MX/static');
const pub = join(root, 'public');

function walk(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    const rel = abs.slice(base.length + 1);
    if (statSync(abs).isDirectory()) out.push(...walk(abs, base));
    else out.push(rel);
  }
  return out;
}

function applyOverlay() {
  const files = walk(overlay);
  const snapshot = [];
  for (const rel of files) {
    const dest = join(pub, rel);
    snapshot.push({
      rel,
      existed: existsSync(dest),
      data: existsSync(dest) ? readFileSync(dest) : null,
    });
    mkdirSync(dirname(dest), { recursive: true });
    cpSync(join(overlay, rel), dest);
  }
  return snapshot;
}

function revertOverlay(snapshot) {
  for (const item of snapshot) {
    const dest = join(pub, item.rel);
    if (item.existed) writeFileSync(dest, item.data);
    else rmSync(dest, { force: true });
  }
}

function assertDistIcons() {
  const manifest = JSON.parse(readFileSync(join(root, 'dist/manifest.json'), 'utf8'));
  const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
  const any = icons.filter((icon) => icon.purpose === 'any');
  const maskable = icons.filter((icon) => icon.purpose === 'maskable');
  if (any.length < 2 || maskable.length < 2) {
    console.error('dist manifest must list separate any and maskable icons');
    process.exit(1);
  }
  if (icons.some((icon) => String(icon.purpose ?? '').includes('any') && String(icon.purpose ?? '').includes('maskable'))) {
    console.error('dist manifest must not reuse one file as both any and maskable');
    process.exit(1);
  }
  const expectedLang = mx ? 'es-MX' : 'pt-BR';
  if (manifest.lang !== expectedLang) {
    console.error(`dist manifest lang is ${manifest.lang}, expected ${expectedLang}`);
    process.exit(1);
  }
  for (const icon of icons) {
    const file = join(root, 'dist', String(icon.src ?? '').replace(/^\//, ''));
    if (!existsSync(file)) {
      console.error(`dist is missing ${icon.src}`);
      process.exit(1);
    }
  }
  const distMask = readFileSync(join(root, 'dist/icon-512-maskable.png'));
  const expectedMask = readFileSync(join(mx ? overlay : pub, 'icon-512-maskable.png'));
  if (!distMask.equals(expectedMask)) {
    console.error(mx ? 'es-MX dist maskable icon is not the Mexico artwork' : 'Brazil dist maskable icon is not the Dona Cida artwork');
    process.exit(1);
  }
}

function assertDistOffline() {
  const offlinePath = join(root, 'dist/offline.html');
  const swPath = join(root, 'dist/sw.js');
  const portraitPath = join(root, 'dist/boot-portrait.webp');
  if (!existsSync(offlinePath) || !existsSync(swPath) || !existsSync(portraitPath)) {
    console.error('dist is missing offline.html, sw.js, or boot-portrait.webp');
    process.exit(1);
  }
  const offline = readFileSync(offlinePath, 'utf8');
  const sw = readFileSync(swPath, 'utf8');
  const expectedName = mx ? 'Doña Lupe' : 'Dona Cida';
  const forbiddenName = mx ? 'Dona Cida' : 'Doña Lupe';
  const expectedRetry = mx ? 'Intentar de nuevo' : 'Tentar de novo';
  if (!offline.includes(expectedName) || offline.includes(forbiddenName) || !offline.includes(expectedRetry)) {
    console.error(mx ? 'es-MX dist offline.html is not the Doña Lupe page' : 'Brazil dist offline.html is not the Dona Cida page');
    process.exit(1);
  }
  if (!sw.includes("request.mode === 'navigate'") || !sw.includes("cache.addAll(PRECACHE)")) {
    console.error('dist sw.js is missing the network-first offline fallback');
    process.exit(1);
  }
  if (!sw.includes("CACHE_PREFIX + 'v9'")) {
    console.error('dist sw.js must use the refreshed app-file cache name');
    process.exit(1);
  }
  if (!sw.includes("'/paper.png'")) {
    console.error('dist sw.js must precache the paper grain');
    process.exit(1);
  }
  if (!sw.includes('async function offlineNavigation(request)') || !sw.includes('await migrateOldCaches();')) {
    console.error('dist sw.js must await the offline fallback and retry migration after online navigations');
    process.exit(1);
  }
  if (!sw.includes('if (!copiedAll) continue;')) {
    console.error('dist sw.js must keep an old cache when migration writes fail');
    process.exit(1);
  }
  if (!sw.includes('function isGoneStatus(status)') || !sw.includes('status === 404 || status === 410')) {
    console.error('dist sw.js must delete cached hashed files only on HTTP 404 or 410');
    process.exit(1);
  }
  if (!sw.includes('async function migrateOldCaches()') || !sw.includes('async function snapshotHashedKeys()')) {
    console.error('dist sw.js must migrate older caches and snapshot files before cleanup');
    process.exit(1);
  }
  if (!sw.includes('async function cacheFirst(request)') || !sw.includes("data.type !== 'CACHE_URLS'")) {
    console.error('dist sw.js must keep hashed app files for later home-screen opens');
    process.exit(1);
  }
  if (!sw.includes('A full or blocked cache must not break a successful download') || !sw.includes('HASHED_APP_FILE')) {
    console.error('dist sw.js must keep serving files when a cache write fails, and must cache hashed files only');
    process.exit(1);
  }
  const distPortrait = readFileSync(portraitPath);
  const expectedPortrait = readFileSync(join(mx ? overlay : pub, 'boot-portrait.webp'));
  if (!distPortrait.equals(expectedPortrait)) {
    console.error(mx ? 'es-MX dist portrait is not Doña Lupe' : 'Brazil dist portrait is not Dona Cida');
    process.exit(1);
  }
}

function assertDistBrazilSeo() {
  if (mx) return;
  const notFound = join(root, 'dist/404.html');
  const home = join(root, 'dist/index.html');
  if (!existsSync(notFound)) {
    console.error('Brazil dist is missing 404.html');
    process.exit(1);
  }
  const html404 = readFileSync(notFound, 'utf8');
  if (!html404.includes('noindex') || !html404.includes('Essa página não existe') || !html404.includes('/tarot-gratis') || !html404.includes('/significado')) {
    console.error('Brazil 404.html must stay noindex, in pt-BR, and link home, tarot-gratis, and significado');
    process.exit(1);
  }
  if (html404.includes('Doña Lupe') || html404.includes('Esta página no existe')) {
    console.error('Brazil 404.html must not pick up the Doña Lupe page');
    process.exit(1);
  }
  const index = readFileSync(home, 'utf8');
  for (const href of ['/tarot-gratis', '/significado', '/significado/tarot', '/significado/cigano', '/termos.html', '/privacidade.html']) {
    if (!index.includes(`href="${href}"`)) {
      console.error(`Brazil index.html is missing crawlable link ${href}`);
      process.exit(1);
    }
  }
}

function assertDistMexicoSeo() {
  if (!mx) return;
  const notFound = join(root, 'dist/404.html');
  const home = join(root, 'dist/index.html');
  if (!existsSync(notFound)) {
    console.error('es-MX dist is missing 404.html');
    process.exit(1);
  }
  const html404 = readFileSync(notFound, 'utf8');
  if (!html404.includes('noindex') || !html404.includes('Esta página no existe') || !html404.includes('/tarot-gratis') || !html404.includes('/significados')) {
    console.error('es-MX 404.html must stay noindex, in es-MX, and link home, tarot-gratis, and significados');
    process.exit(1);
  }
  if (html404.includes('Dona Cida') || html404.includes('Essa página não existe')) {
    console.error('es-MX 404.html must not ship the Brazil page');
    process.exit(1);
  }
  const index = readFileSync(home, 'utf8');
  for (const href of ['/tarot-gratis', '/significados', '/significados/tarot', '/significados/baraja-gitana', '/terminos.html', '/privacidad.html']) {
    if (!index.includes(`href="${href}"`)) {
      console.error(`es-MX index.html is missing crawlable link ${href}`);
      process.exit(1);
    }
  }
}

function run(cmd, args) {
  const r = spawnSync(cmd, args, {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      EXPO_UNSTABLE_TREE_SHAKING: '1',
      EXPO_UNSTABLE_METRO_OPTIMIZE_GRAPH: '1',
    },
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

let overlaid = [];
try {
  if (mx) {
    run('node', ['scripts/gen-significados.mjs']);
    overlaid = applyOverlay();
    console.log(`es-MX overlay: ${overlaid.length} files copied onto public/`);
  } else {
    run('node', ['scripts/gen-significado.mjs']);
  }
  run('npx', ['expo', 'export', '--platform', 'web']);
  assertDistIcons();
  assertDistOffline();
  assertDistBrazilSeo();
  if (mx) {
    rmSync(join(root, 'dist/significado'), { recursive: true, force: true });
    // Same filenames are not replaced by the overlay, so the Brazil copies would otherwise ship.
    for (const name of ['privacidade.html', 'termos.html', 'termos-criadores.html', 'criadores.html', 'dona-cida.jpg', 'og-donacida.jpg']) {
      rmSync(join(root, 'dist', name), { force: true });
    }
    rmSync(join(root, 'dist/combinacoes-baralho-cigano'), { recursive: true, force: true });
    rmSync(join(root, 'dist/tarot-do-amor-gratis'), { recursive: true, force: true });
    for (const rel of ['tarot-del-amor-gratis', 'combinaciones-baraja-gitana', 'baraja-gitana-36-cartas']) {
      if (!existsSync(join(root, 'dist', rel, 'index.html'))) {
        console.error(`es-MX dist is missing /${rel}`);
        process.exit(1);
      }
    }
    assertDistMexicoSeo();
    const portugueseCreators = join(root, 'dist/termos-criadores.html');
    if (existsSync(portugueseCreators)) {
      console.error('es-MX dist still has Portuguese termos-criadores.html');
      process.exit(1);
    }
    const sample = join(root, 'dist/significados/tarot/el-loco/index.html');
    if (!existsSync(sample)) {
      console.error('es-MX dist is missing /significados/tarot/el-loco');
      process.exit(1);
    }
    const gratis = join(root, 'dist/tarot-gratis/index.html');
    if (!existsSync(gratis)) {
      console.error('es-MX dist is missing /tarot-gratis');
      process.exit(1);
    }
    const keyFile = join(root, 'dist/cc8dbfbc454df8f8237602ef0ba173e7.txt');
    if (!existsSync(keyFile)) {
      console.error('es-MX dist is missing the IndexNow key file');
      process.exit(1);
    }
    console.log('es-MX: removed Portuguese pages, dona-cida.jpg, and /significado from dist');
  }
} finally {
  if (overlaid.length) revertOverlay(overlaid);
}
