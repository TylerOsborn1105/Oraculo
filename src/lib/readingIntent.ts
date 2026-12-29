/** Landing intent from SEO pages: deck, love focus, optional question. Survives the onboarding redirect. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { DeckId } from '@/decks';
import type { Focus } from '@/markets/types';

export const INTENT_KEY = 'reading_intent_v1';

export type ReadingIntent = {
  deck?: DeckId;
  focus?: Focus;
  q?: string;
};

const FOCUSES = new Set<Focus>(['love', 'work', 'family', 'self']);

function asDeck(raw: string | null | undefined): DeckId | undefined {
  return raw === 'cigano' || raw === 'tarot' ? raw : undefined;
}

function asFocus(raw: string | null | undefined): Focus | undefined {
  return raw && FOCUSES.has(raw as Focus) ? (raw as Focus) : undefined;
}

function asQuestion(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const text = raw.trim().slice(0, 300);
  return text.length >= 8 ? text : undefined;
}

export function parseReadingIntent(search: string | undefined): ReadingIntent | null {
  if (!search) return null;
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const intent: ReadingIntent = {};
  const deck = asDeck(q.get('deck'));
  const focus = asFocus(q.get('focus'));
  const question = asQuestion(q.get('q'));
  if (deck) intent.deck = deck;
  if (focus) intent.focus = focus;
  if (question) intent.q = question;
  return intent.deck || intent.focus || intent.q ? intent : null;
}

export async function captureReadingIntent(): Promise<ReadingIntent | null> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return loadReadingIntent();
  }
  const incoming = parseReadingIntent(window.location.search);
  if (incoming) {
    await AsyncStorage.setItem(INTENT_KEY, JSON.stringify(incoming)).catch(() => {});
    return incoming;
  }
  return loadReadingIntent();
}

export async function loadReadingIntent(): Promise<ReadingIntent | null> {
  try {
    const raw = await AsyncStorage.getItem(INTENT_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as ReadingIntent;
    const intent: ReadingIntent = {};
    if (value.deck === 'cigano' || value.deck === 'tarot') intent.deck = value.deck;
    if (value.focus && FOCUSES.has(value.focus)) intent.focus = value.focus;
    if (typeof value.q === 'string') {
      const question = asQuestion(value.q);
      if (question) intent.q = question;
    }
    return intent.deck || intent.focus || intent.q ? intent : null;
  } catch {
    return null;
  }
}

export async function clearReadingIntent() {
  await AsyncStorage.removeItem(INTENT_KEY).catch(() => {});
}
