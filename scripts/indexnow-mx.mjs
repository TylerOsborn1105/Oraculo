/**
 * Submit the Mexico sitemap URLs to IndexNow.
 * Not part of the build. Run by hand after donalupe.app is deployed:
 *   node scripts/indexnow-mx.mjs
 *
 * The key file is markets/es-MX/static/<key>.txt, copied to the site root
 * only by the es-MX overlay (https://donalupe.app/<key>.txt).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = join(ROOT, 'markets/es-MX/static');
const HOST = 'donalupe.app';
const ENDPOINT = 'https://api.indexnow.org/indexnow';

function keyFile() {
  const names = readdirSync(STATIC).filter((name) => /^[0-9a-f]{32}\.txt$/i.test(name));
  if (names.length !== 1) {
    throw new Error(`expected one 32-hex key file in markets/es-MX/static, found ${names.length}`);
  }
  const name = names[0];
  const key = readFileSync(join(STATIC, name), 'utf8').trim();
  if (key.toLowerCase() !== name.slice(0, -4).toLowerCase()) {
    throw new Error(`${name} contents do not match its filename`);
  }
  return { name, key };
}

function sitemapUrls() {
  const xml = readFileSync(join(STATIC, 'sitemap.xml'), 'utf8');
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  if (!urls.length) throw new Error('Mexico sitemap has no <loc> entries');
  for (const url of urls) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error(`sitemap loc is not a URL: ${url}`);
    }
    if (parsed.protocol !== 'https:' || parsed.host !== HOST) {
      throw new Error(`sitemap loc is not on https://${HOST}: ${url}`);
    }
  }
  return urls;
}

const { name, key } = keyFile();
const urlList = sitemapUrls();
const keyLocation = `https://${HOST}/${name}`;
const body = { host: HOST, key, keyLocation, urlList };

const response = await fetch(ENDPOINT, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify(body),
});
const text = await response.text();
console.log(`POST ${ENDPOINT} -> ${response.status} ${response.statusText}`);
console.log(`host=${HOST} keyLocation=${keyLocation} urls=${urlList.length}`);
if (text) console.log(text.slice(0, 500));
if (!response.ok) process.exit(1);
