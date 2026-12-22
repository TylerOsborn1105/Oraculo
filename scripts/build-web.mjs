// Web build used by Vercel (see vercel.json).
// Brazil: regenerate the Portuguese card pages, then export. Public files stay as committed.
// Mexico (EXPO_PUBLIC_FORCE_MARKET=es-MX): generate /significados into the overlay,
// copy markets/es-MX/static over public/ for this build only, export, drop the
// Portuguese /significado pages from dist, then put public/ back.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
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
  for (const rel of files) {
    const dest = join(pub, rel);
    mkdirSync(dirname(dest), { recursive: true });
    cpSync(join(overlay, rel), dest);
  }
  return files;
}

function revertOverlay(files) {
  for (const rel of files) {
    const dest = join(pub, rel);
    const tracked = spawnSync('git', ['ls-files', '--error-unmatch', '--', dest], { cwd: root, stdio: 'ignore' });
    if (tracked.status === 0) spawnSync('git', ['checkout', '--', dest], { cwd: root, stdio: 'ignore' });
    else rmSync(dest, { force: true });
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
  if (mx) {
    rmSync(join(root, 'dist/significado'), { recursive: true, force: true });
    // Same filenames are not replaced by the overlay, so the Brazil copies would otherwise ship.
    for (const name of ['privacidade.html', 'termos.html', 'termos-criadores.html', 'criadores.html', 'dona-cida.jpg', 'og-donacida.jpg']) {
      rmSync(join(root, 'dist', name), { force: true });
    }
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
