// First-touch marketing source: tagged visits, creator + Facebook, returning users,
// offline props, Chrome handoff, and both markets. Never writes a social channel into events.ref.
// Run: node --experimental-strip-types scripts/marketing-source-test.mjs
import { readFileSync } from 'node:fs';
import {
  acqEventProps,
  applyAcqHandoffParams,
  detectAcq,
  parseStoredAcq,
  resolveFirstTouch,
  sanitizeAcqToken,
} from '../src/lib/acq.ts';

function read(path) {
  return readFileSync(path, 'utf8');
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

function assert(cond, msg) {
  if (!cond) fail(msg);
}

function same(actual, expected, msg) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) fail(`${msg}\n  expected ${e}\n  got      ${a}`);
}

const OWNER_PAGE = '?utm_source=facebook&utm_medium=organic_social&utm_content=page';
const OWNER_POST = '?utm_source=facebook&utm_medium=organic_social&utm_content=post';

// Owner's Facebook Page website link, exact query string.
same(
  detectAcq({ search: OWNER_PAGE }),
  { source: 'facebook', via: 'utm', medium: 'organic_social', content: 'page' },
  'the Facebook Page website URL must be captured as facebook / organic_social / page',
);
same(
  detectAcq({ search: OWNER_POST }),
  { source: 'facebook', via: 'utm', medium: 'organic_social', content: 'post' },
  'caption links with utm_content=post must be captured',
);

// Allowlisted sources, including aliases and mixed case.
same(detectAcq({ search: '?utm_source=Instagram' })?.source, 'instagram', 'utm_source is case-insensitive');
same(detectAcq({ search: '?utm_source=fb' })?.source, 'facebook', 'fb alias maps to facebook');
same(detectAcq({ search: '?utm_source=tiktok' })?.source, 'tiktok', 'tiktok is allowlisted');
same(detectAcq({ search: '?utm_source=youtube' })?.source, 'youtube', 'youtube is allowlisted');
same(detectAcq({ search: '?utm_source=kwai' })?.source, 'kwai', 'kwai is allowlisted');
same(detectAcq({ search: '?utm_source=whatsapp' })?.source, 'whatsapp', 'whatsapp is allowlisted');
same(
  detectAcq({ search: '?utm_source=google&utm_medium=organic&utm_content=significado-cigano-36-cruz' }),
  { source: 'google', via: 'utm', medium: 'organic', content: 'significado-cigano-36-cruz' },
  'organic Google CTAs must be captured as google / organic / page',
);
same(
  detectAcq({ search: '?utm_source=google&utm_medium=organic&utm_content=significados-baraja-gitana-la-cruz' }),
  { source: 'google', via: 'utm', medium: 'organic', content: 'significados-baraja-gitana-la-cruz' },
  'Mexico organic Google CTAs must be captured as google / organic / page',
);
assert(detectAcq({ search: '?utm_source=newsletter' }) == null, 'unknown utm_source must not become a channel');

// Medium and content are sanitized; junk is dropped rather than stored raw.
same(sanitizeAcqToken('Organic Social!'), 'organicsocial', 'medium sanitizer strips spaces and punctuation after lowercasing');
same(
  detectAcq({ search: '?utm_source=facebook&utm_medium=Organic_Social&utm_content=Page<script>' }),
  { source: 'facebook', via: 'utm', medium: 'organic_social', content: 'pagescript' },
  'utm_medium and utm_content must be sanitized',
);

// fbclid presence only. The value never appears on the stored touch.
const click = detectAcq({ search: '?fbclid=IwAR0realClickIdNeverStore' });
same(click, { source: 'facebook', via: 'fbclid', fbclid: true }, 'fbclid alone marks facebook');
assert(!JSON.stringify(click).includes('IwAR0realClickIdNeverStore'), 'fbclid value must never be stored');
same(
  detectAcq({ search: `${OWNER_PAGE}&fbclid=IwAR0realClickIdNeverStore` }),
  { source: 'facebook', via: 'utm', medium: 'organic_social', content: 'page', fbclid: true },
  'tagged Facebook visits still record that fbclid was present',
);

// Referrer hosts, including Facebook and Instagram link shims.
same(detectAcq({ referrer: 'https://m.facebook.com/' })?.source, 'facebook', 'm.facebook.com referrer');
same(detectAcq({ referrer: 'https://l.instagram.com/' })?.source, 'instagram', 'l.instagram.com referrer');
same(detectAcq({ referrer: 'https://lm.facebook.com/l.php' })?.via, 'referrer', 'facebook referrer via');

// In-app UA fallback when the URL and referrer are empty.
same(
  detectAcq({ userAgent: 'Mozilla/5.0 (Linux; Android 14) FBAN/FB4A FBAV/450.0' })?.source,
  'facebook',
  'Facebook in-app UA is a fallback',
);
same(
  detectAcq({ userAgent: 'Mozilla/5.0 Instagram 300.0.0' })?.source,
  'instagram',
  'Instagram in-app UA is a fallback',
);

// Untagged visit: no marketing source.
assert(detectAcq({ search: '', referrer: '', userAgent: 'Mozilla/5.0 Chrome/120' }) == null, 'untagged visits stay organic');
assert(detectAcq({ search: '?c=maria' }) == null, 'a creator link alone is not a social source');

// Creator plus Facebook: creator code is a separate query param; social source is still recorded.
same(
  detectAcq({ search: `?c=maria&utm_source=facebook&utm_medium=organic_social&utm_content=page` }),
  { source: 'facebook', via: 'utm', medium: 'organic_social', content: 'page' },
  'creator + Facebook still records the social source',
);

// Returning users keep the first touch. An existing untagged user is not rewritten by a later Facebook click.
const first = detectAcq({ search: OWNER_PAGE });
same(
  resolveFirstTouch({ stored: first, alreadyOpened: true, detected: detectAcq({ search: '?utm_source=instagram' }) }),
  first,
  'returning users keep the first marketing source',
);
assert(
  resolveFirstTouch({ stored: null, alreadyOpened: true, detected: detectAcq({ search: OWNER_PAGE }) }) == null,
  'an existing user who first arrived untagged stays untagged',
);
same(
  resolveFirstTouch({ stored: null, alreadyOpened: false, detected: first }),
  first,
  'a new tagged visit stores the first touch',
);

// Stored JSON round-trip ignores a leaked click id.
same(
  parseStoredAcq(JSON.stringify({ source: 'facebook', via: 'utm', medium: 'organic_social', content: 'page', fbclid: true })),
  { source: 'facebook', via: 'utm', medium: 'organic_social', content: 'page', fbclid: true },
  'stored first touch round-trips',
);
assert(parseStoredAcq('{"source":"newsletter"}') == null, 'stored unknown sources are dropped');

// Event props never include the click id, and untagged visits add nothing.
same(
  acqEventProps(detectAcq({ search: `${OWNER_PAGE}&fbclid=secret` })),
  { acq_source: 'facebook', acq_via: 'utm', acq_medium: 'organic_social', acq_content: 'page', acq_fbclid: true },
  'event props carry the first-touch source',
);
same(acqEventProps(null), {}, 'untagged visits add no marketing props');

// Offline: the same props ride on queued events, so reconnect still attributes the visit.
const queued = { name: 'first_open', props: { platform: 'web', ...acqEventProps(first) }, ref: null, market: 'pt-BR' };
same(queued.props.acq_source, 'facebook', 'offline queue keeps the marketing source on first_open');
same(queued.ref, null, 'offline facebook visit must not invent a creator ref');

// Handoff: Chrome gets utm params and a presence flag, never the original fbclid, and keeps ?c=.
const handoff = new URLSearchParams({ c: 'maria', fbclid: 'IwAR0realClickIdNeverStore' });
applyAcqHandoffParams(handoff, detectAcq({ search: `?c=maria${OWNER_PAGE.replace('?', '&')}&fbclid=IwAR0realClickIdNeverStore` }));
same(handoff.get('c'), 'maria', 'handoff keeps the creator code');
same(handoff.get('utm_source'), 'facebook', 'handoff carries utm_source into Chrome');
same(handoff.get('utm_medium'), 'organic_social', 'handoff carries utm_medium');
same(handoff.get('utm_content'), 'page', 'handoff carries utm_content');
same(handoff.get('fbclid'), '1', 'handoff records fbclid presence only');
assert(handoff.get('fbclid') !== 'IwAR0realClickIdNeverStore', 'handoff must not copy the real fbclid');

// Both markets share this client. Market id is stamped on the event, not used to pick a source.
const track = read('src/lib/track.ts');
const pwa = read('src/lib/pwa.ts');
const acq = read('src/lib/acq.ts');
assert(track.includes("from './acq'"), 'track.ts must use the marketing-source helper');
assert(track.includes('ACQ_KEY'), 'first-touch source must persist separately from the creator ref');
assert(acq.includes("acq_v1"), 'the marketing-source storage key must stay distinct from ref_v1');
assert(track.includes('withAcq'), 'every event must carry the first-touch source so a missing first_open still attributes');
assert(track.includes('market: market.id'), 'events still stamp the market');
assert(!track.includes("fromUrl = q.get('utm_source')"), 'utm_source must never become the creator ref');
assert(!/ref = .*utm_source/.test(track), 'social sources must never be written to events.ref');
assert(track.includes("c.toLowerCase()"), 'creator codes still come from ?c=');
assert(pwa.includes('applyAcqHandoffParams'), 'Chrome handoff must carry the marketing source');
assert(pwa.includes("q.delete('fbclid')"), 'handoff must drop the real fbclid before opening Chrome');
assert(pwa.includes('firstTouchAcq'), 'handoff must read the stored first touch');
assert(acq.includes("q.has('fbclid')"), 'fbclid is detected by presence');
assert(!acq.includes('fbclid: q.get'), 'fbclid value must not be copied onto the touch');

const pt = read('src/markets/pt-BR/index.ts');
const es = read('src/markets/es-MX/index.ts');
assert(pt.includes("id: 'pt-BR'"), 'Brazil market id');
assert(es.includes("id: 'es-MX'"), 'Mexico market id');

console.log('marketing-source-test: ok');
