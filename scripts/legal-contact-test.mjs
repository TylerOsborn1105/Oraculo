// es-MX legal pages must use the one address in markets/es-MX/legalContact.mjs.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { LEGAL_EMAIL, LEGAL_OPERATOR } from '../markets/es-MX/legalContact.mjs';

const dir = 'markets/es-MX/static';
const mxPages = ['privacidad.html', 'terminos.html', 'creadores.html', 'terminos-creadores.html'];
const pages = [...mxPages, ...mxPages.map((name) => name.replace('.html', '-eeuu.html'))];
for (const name of pages) {
  if (!readdirSync(dir).includes(name)) {
    console.error('missing', name);
    process.exit(1);
  }
}
let failed = false;
for (const name of pages) {
  const text = readFileSync(join(dir, name), 'utf8');
  if (!text.includes(LEGAL_EMAIL) || !text.includes(LEGAL_OPERATOR)) {
    console.error(name, 'is missing the legal contact constant');
    failed = true;
  }
  if (text.includes('[EMAIL') || text.includes('borrador') || text.includes('Borrador') || text.includes('example.com')) {
    console.error(name, 'still has a placeholder or draft banner');
    failed = true;
  }
  const emails = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [];
  const other = emails.filter((e) => e !== LEGAL_EMAIL);
  if (other.length) {
    console.error(name, 'has another email', other);
    failed = true;
  }
}
if (!pages.length) {
  console.error('no es-MX html pages');
  failed = true;
}
const build = readFileSync('scripts/build-web.mjs', 'utf8');
if (!build.includes("'termos-criadores.html'")) {
  console.error('es-MX build does not remove Portuguese termos-criadores.html');
  failed = true;
}
const spanish = readFileSync('markets/es-MX/static/sitemap.xml', 'utf8')
  + pages.map((name) => readFileSync(join(dir, name), 'utf8')).join('\n');
if (spanish.includes('termos-criadores') || spanish.includes('donacida.app') || spanish.includes('Dona Cida')) {
  console.error('es-MX pages link the Portuguese creator terms or the Brazil brand');
  failed = true;
}
if (failed) process.exit(1);
console.log(pages.length, 'Doña Lupe legal pages use', LEGAL_EMAIL);
