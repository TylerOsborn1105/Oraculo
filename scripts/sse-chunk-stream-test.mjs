// Incremental SSE chunks, legacy full-text deltas, UTF-8 boundaries, and rewrite replacement.
// Run: node --experimental-strip-types scripts/sse-chunk-stream-test.mjs
import { readFileSync } from 'node:fs';
import { applyDeltaPayload, readSseReading } from '../src/lib/sseReading.ts';
import { deltaStreamBytes, makeLiveDeltaSink, sseEncode } from '../supabase/functions/_shared/sseDelta.ts';

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

function assert(cond, msg) {
  if (!cond) fail(msg);
}

const PT_LETTER =
  'Hoje o coração pede calma. Você já atravessou a névoa, e a próxima escolha pode ser simples: um passo, depois outro. ✨ Confie no que o corpo já sabe.';
const ES_LETTER =
  'Hoy el corazón pide calma. Tú ya cruzaste la niebla, y la siguiente elección puede ser simple: un paso, después otro. ✨ Confía en lo que el cuerpo ya sabe.';
const PT_REWRITE =
  'Hoje o cansaço pede calma. Você já atravessou a névoa, e a próxima escolha pode ser simples: um passo, depois outro. ✨ Confie no que o corpo já sabe.';

function snapshotsOf(text, size) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    i = Math.min(text.length, i + size);
    const code = text.charCodeAt(i - 1);
    if (code >= 0xd800 && code <= 0xdbff && i < text.length) i += 1;
    out.push(text.slice(0, i));
  }
  return out;
}

function collect(chunks) {
  const events = [];
  const sink = makeLiveDeltaSink((event, data) => events.push({ event, data }), chunks);
  return { events, sink };
}

function replay(events) {
  let text = '';
  for (const ev of events) {
    if (ev.event !== 'delta') continue;
    const next = applyDeltaPayload(text, ev.data);
    if (next === null) fail('delta payload was neither chunk nor text: ' + JSON.stringify(ev.data));
    text = next;
  }
  return text;
}

function sseResponseFromBytes(bytes, splitAt) {
  const stream = new ReadableStream({
    start(controller) {
      if (splitAt == null) {
        controller.enqueue(bytes);
      } else {
        controller.enqueue(bytes.slice(0, splitAt));
        controller.enqueue(bytes.slice(splitAt));
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
}

function encodeReading({ letter, mode, rewrite, snapshots }) {
  const encoder = new TextEncoder();
  const parts = [];
  const send = (event, data) => parts.push(sseEncode(event, data));
  send('meta', { cards: [{ key: 'major_00', reversed: false }], positions: ['Hoje'], kind: 'daily' });
  const sink = makeLiveDeltaSink(send, mode === 'chunk');
  for (const full of snapshots) sink.onDelta(full);
  if (rewrite) sink.onReplace(rewrite);
  const finalText = rewrite ?? letter;
  send('done', {
    id: 'reading-1',
    cards: [{ key: 'major_00', reversed: false }],
    positions: ['Hoje'],
    text: finalText,
  });
  return encoder.encode(parts.join(''));
}

// --- sink: incremental chunks vs legacy full text ---
{
  const snaps = snapshotsOf(PT_LETTER, 5);
  const chunked = collect(true);
  for (const full of snaps) chunked.sink.onDelta(full);
  assert(chunked.events.length === snaps.length, 'chunk mode must emit one delta per growing snapshot');
  assert(chunked.events.every((e) => e.event === 'delta' && typeof e.data.chunk === 'string' && e.data.text === undefined),
    'chunk mode must send { chunk } while the letter grows');
  assert(chunked.events.every((e) => e.data.chunk.length > 0), 'chunk mode must skip empty slices');
  assert(replay(chunked.events) === PT_LETTER, 'chunk deltas must rebuild the Portuguese letter');

  const legacy = collect(false);
  for (const full of snaps) legacy.sink.onDelta(full);
  assert(legacy.events.every((e) => e.event === 'delta' && e.data.text && e.data.chunk === undefined),
    'legacy mode must keep sending { text: fullSoFar }');
  assert(legacy.events.at(-1).data.text === PT_LETTER, 'legacy last delta must be the full letter');
  assert(replay(legacy.events) === PT_LETTER, 'legacy text deltas must replace into the same letter');
}

{
  const snaps = snapshotsOf(ES_LETTER, 4);
  const chunked = collect(true);
  for (const full of snaps) chunked.sink.onDelta(full);
  assert(replay(chunked.events) === ES_LETTER, 'chunk deltas must rebuild the Spanish letter');
}

// empty / duplicate snapshots must not emit a blank chunk
{
  const chunked = collect(true);
  chunked.sink.onDelta('');
  chunked.sink.onDelta('Oi');
  chunked.sink.onDelta('Oi');
  assert(chunked.events.length === 1 && chunked.events[0].data.chunk === 'Oi',
    'duplicate or empty snapshots must not emit extra chunks');
}

// rewrite / reset replaces instead of appending
{
  const chunked = collect(true);
  for (const full of snapshotsOf(PT_LETTER, 8)) chunked.sink.onDelta(full);
  chunked.sink.onReplace(PT_REWRITE);
  const last = chunked.events.at(-1);
  assert(last.data.text === PT_REWRITE && last.data.chunk === undefined,
    'rewrite must emit { text: fullText } so the client replaces the draft');
  assert(replay(chunked.events) === PT_REWRITE, 'rewrite replacement must win over appended draft chunks');

  const legacy = collect(false);
  for (const full of snapshotsOf(PT_LETTER, 8)) legacy.sink.onDelta(full);
  legacy.sink.onReplace(PT_REWRITE);
  assert(legacy.events.at(-1).data.text === PT_REWRITE, 'legacy rewrite still sends the full replacement text');
}

// a snapshot that is not a prefix of what was already sent is treated as a replace
{
  const chunked = collect(true);
  chunked.sink.onDelta('rascunho antigo');
  chunked.sink.onDelta(PT_REWRITE);
  assert(chunked.events.at(-1).data.text === PT_REWRITE, 'non-prefix snapshot must replace, not append');
  assert(replay(chunked.events) === PT_REWRITE, 'non-prefix replace must rebuild the new letter');
}

// applyDeltaPayload: text wins, chunk appends, unknown payloads ignored
assert(applyDeltaPayload('abc', { text: 'xyz' }) === 'xyz', 'text payload replaces');
assert(applyDeltaPayload('Você ', { chunk: 'já sabe ✨' }) === 'Você já sabe ✨', 'chunk payload appends accents and emoji');
assert(applyDeltaPayload('keep', { nope: true }) === null, 'unknown delta payload is ignored');
assert(applyDeltaPayload('draft', { text: 'fixed', chunk: 'nope' }) === 'fixed', 'full text wins if both fields arrive');

// --- parser: both protocols, rewrite, and UTF-8 splits ---
async function parseBytes(bytes, splitAt, hooks) {
  return readSseReading(sseResponseFromBytes(bytes, splitAt), hooks);
}

async function assertParsed(letter, mode, rewrite) {
  const snapshots = snapshotsOf(letter, 6);
  const bytes = encodeReading({ letter, mode, rewrite, snapshots });
  const seen = [];
  const reading = await parseBytes(bytes, undefined, { onText: (text) => seen.push(text) });
  const expected = rewrite ?? letter;
  assert(reading.id === 'reading-1', 'done event must supply the persisted reading id');
  assert(reading.text === expected, mode + ' parser must finish on the final letter');
  assert(seen.length > 0, 'parser must surface live text to the UI hooks');
  assert(seen.at(-1) === (rewrite ?? snapshots.at(-1)), 'last live hook text must match the last streamed letter');

  // Split the UTF-8 body at every byte, including inside ã / ç / é / ✨ sequences.
  for (let i = 1; i < bytes.length; i++) {
    const split = await parseBytes(bytes, i);
    assert(split.text === expected, `UTF-8 split at byte ${i} must still rebuild the letter`);
  }
}

await assertParsed(PT_LETTER, 'chunk');
await assertParsed(ES_LETTER, 'chunk');
await assertParsed(PT_LETTER, 'legacy');
await assertParsed(ES_LETTER, 'legacy');
await assertParsed(PT_LETTER, 'chunk', PT_REWRITE);
await assertParsed(PT_LETTER, 'legacy', PT_REWRITE);

// mixed stream: older server sends only { text } even if the client asked for chunks
{
  const encoder = new TextEncoder();
  const body = [
    sseEncode('meta', { cards: [], positions: ['Hoy'], kind: 'ask' }),
    sseEncode('delta', { text: 'Hoy ' }),
    sseEncode('delta', { text: 'Hoy el corazón' }),
    sseEncode('delta', { chunk: ' pide calma.' }),
    sseEncode('done', { id: 'mixed-1', cards: [], positions: ['Hoy'], text: 'Hoy el corazón pide calma.' }),
  ].join('');
  const reading = await parseBytes(encoder.encode(body));
  assert(reading.text === 'Hoy el corazón pide calma.', 'client must accept legacy text snapshots and later chunks');
}

// crisis / error / JSON fallback stay on the existing client path
const api = readFileSync('src/lib/api.ts', 'utf8');
const readingFn = readFileSync('supabase/functions/reading/index.ts', 'utf8');
assert(api.includes('stream_chunks: true'), 'client must opt in to incremental chunks');
assert(api.includes('parseJsonReading'), 'JSON fallback must stay');
assert(readingFn.includes('body.stream_chunks === true'), 'server must emit chunks only when asked');
assert(readingFn.includes("send('meta'"), 'meta event must stay');
assert(readingFn.includes("send('done'"), 'done event must stay');
assert(readingFn.includes('CRISIS_RE.test'), 'crisis short-circuit must stay');
assert(readingFn.includes('makeLiveDeltaSink(send, wantChunks)'), 'every live reading kind must use the shared delta sink');

// --- before/after byte size for a typical streamed letter ---
function report(label, letter) {
  const snaps = snapshotsOf(letter, 4);
  const before = deltaStreamBytes(snaps, false);
  const after = deltaStreamBytes(snaps, true);
  console.log(`${label}: ${snaps.length} deltas, cumulative ${before} bytes -> chunks ${after} bytes`);
  return { before, after, deltas: snaps.length, chars: letter.length };
}

const dailyPt = report('daily pt-BR sample', PT_LETTER);
const askPt = report(
  'ask pt-BR sample',
  `${PT_LETTER} ${PT_LETTER} ${PT_LETTER} A carta não fala pela outra pessoa: fala do que você pode escolher agora, com os pés no chão e o peito aberto.`,
);
const specialEs = report(
  'special es-MX sample',
  `${ES_LETTER} ${ES_LETTER} ${ES_LETTER} ${ES_LETTER} La lectura cierra con un consejo claro para tu propio camino, sin adivinar lo que otra persona siente.`,
);

assert(dailyPt.after < dailyPt.before, 'chunk streaming must shrink a daily letter');
assert(askPt.after < 8_000 && askPt.before > 20_000, 'ask-sized sample should show the cumulative vs chunk gap');
assert(specialEs.after < specialEs.before / 5, 'special-sized sample must drop well below cumulative resends');

console.log('sse-chunk-stream-test: ok');
