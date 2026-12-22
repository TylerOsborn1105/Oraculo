/** Live reading SSE deltas. Legacy clients get the full letter so far; chunk clients get only the new slice. */

export type LiveDeltaSink = {
  onDelta: (full: string) => void;
  onReplace: (full: string) => void;
};

export function sseEncode(event: string, data: unknown) {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/**
 * Turn growing model text into SSE `delta` payloads.
 * `chunks: false` keeps `{ text: fullSoFar }` for tabs that only sent `stream: true`.
 * `chunks: true` emits `{ chunk }` while the letter grows, and `{ text }` when a rewrite replaces it.
 */
export function makeLiveDeltaSink(
  send: (event: string, data: unknown) => void,
  chunks: boolean,
): LiveDeltaSink {
  let sent = '';
  const emitFull = (full: string) => {
    sent = full;
    send('delta', { text: full });
  };
  return {
    onDelta(full: string) {
      if (!chunks) {
        emitFull(full);
        return;
      }
      if (full.startsWith(sent)) {
        const chunk = full.slice(sent.length);
        sent = full;
        if (chunk) send('delta', { chunk });
        return;
      }
      emitFull(full);
    },
    onReplace(full: string) {
      emitFull(full);
    },
  };
}

/** Byte size of the `delta` frames for a sequence of growing snapshots. */
export function deltaStreamBytes(snapshots: string[], chunks: boolean): number {
  const encoder = new TextEncoder();
  let total = 0;
  const sink = makeLiveDeltaSink((event, data) => {
    total += encoder.encode(sseEncode(event, data)).length;
  }, chunks);
  for (const full of snapshots) sink.onDelta(full);
  return total;
}
