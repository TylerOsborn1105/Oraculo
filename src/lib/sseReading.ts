type Reading = {
  id: string;
  cards: { key: string; reversed: boolean }[];
  positions: string[];
  text: string;
  freeLeft?: number | null;
  streak?: number;
  gift?: 'question' | 'special' | null;
  next?: { in: number; kind: 'question' | 'special' } | null;
  saved?: boolean;
  saveAvailable?: boolean;
  crisis?: boolean;
};

export type ReadingStreamHooks = {
  onMeta?: (partial: Reading) => void;
  onText?: (text: string) => void;
};

export class SseStreamError extends Error {
  code: unknown;
  status?: number;
  constructor(code: unknown, status?: number) {
    super(typeof code === 'string' ? code : 'generic');
    this.name = 'SseStreamError';
    this.code = code;
    this.status = status;
  }
}

type Acc = { reading: Reading | null; text: string };

/** `{ text }` replaces the letter (legacy snapshots and rewrite/reset). `{ chunk }` appends. */
export function applyDeltaPayload(current: string, data: Record<string, unknown>): string | null {
  if (typeof data.text === 'string') return data.text;
  if (typeof data.chunk === 'string') return current + data.chunk;
  return null;
}

function applyEvent(
  event: string,
  data: Record<string, unknown>,
  acc: Acc,
  hooks: ReadingStreamHooks | undefined,
  status: number,
) {
  if (event === 'meta') {
    acc.reading = {
      id: typeof data.id === 'string' ? data.id : 'streaming',
      cards: (data.cards as Reading['cards']) ?? [],
      positions: (data.positions as string[]) ?? [],
      text: acc.text,
    };
    hooks?.onMeta?.(acc.reading);
  } else if (event === 'delta') {
    const next = applyDeltaPayload(acc.text, data);
    if (next === null) return;
    acc.text = next;
    if (acc.reading) acc.reading = { ...acc.reading, text: acc.text };
    hooks?.onText?.(acc.text);
  } else if (event === 'replace' && typeof data.text === 'string') {
    acc.text = data.text;
    if (acc.reading) acc.reading = { ...acc.reading, text: acc.text };
    hooks?.onText?.(acc.text);
  } else if (event === 'done') {
    acc.reading = data as unknown as Reading;
    acc.text = acc.reading.text ?? acc.text;
  } else if (event === 'error') {
    throw new SseStreamError(data.error, status);
  }
}

function consumeBlock(
  block: string,
  acc: Acc,
  hooks: ReadingStreamHooks | undefined,
  status: number,
) {
  let event = 'message';
  const dataLines: string[] = [];
  for (const line of block.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
  }
  if (!dataLines.length) return;
  applyEvent(event, JSON.parse(dataLines.join('')) as Record<string, unknown>, acc, hooks, status);
}

/** Parse a live reading SSE body, including UTF-8 sequences split across network reads. */
export async function readSseReading(res: Response, hooks?: ReadingStreamHooks): Promise<Reading> {
  const acc: Acc = { reading: null, text: '' };
  const reader = res.body?.getReader?.();
  if (reader) {
    const decoder = new TextDecoder();
    let buf = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const parts = buf.split('\n\n');
      buf = parts.pop() ?? '';
      for (const part of parts) consumeBlock(part, acc, hooks, res.status);
    }
    buf += decoder.decode();
    if (buf.trim()) consumeBlock(buf, acc, hooks, res.status);
  } else {
    const raw = await res.text();
    for (const part of raw.split('\n\n')) if (part.trim()) consumeBlock(part, acc, hooks, res.status);
  }
  if (!acc.reading?.id || acc.reading.id === 'streaming') throw new SseStreamError('generic', res.status);
  return acc.reading;
}
