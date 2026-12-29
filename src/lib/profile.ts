import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Focus, GoalDeck, Relationship } from '@/markets';

export type Address = 'f' | 'm' | 'n';

export type LocalProfile = {
  onboarded: boolean;
  ageOk: boolean;
  name?: string;
  /** ISO yyyy-mm-dd */
  birthDate?: string;
  focus?: Focus;
  relationship?: Relationship;
  notifications: boolean;
  /** How the person wants to be addressed in readings. Unset counts as neutral. */
  address?: Address;
  /** The one-time question has been shown (or answered), so it never comes back by itself. */
  addressAsked?: boolean;
  /** Default deck for later questions, chosen in the goal flow. */
  deckPref?: GoalDeck;
};

const KEY = 'profile_v2';
const EMPTY: LocalProfile = { onboarded: false, ageOk: false, notifications: false };

export async function loadProfile(): Promise<LocalProfile> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? { ...EMPTY, ...JSON.parse(raw) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

export async function storeProfile(p: LocalProfile) {
  await AsyncStorage.setItem(KEY, JSON.stringify(p)).catch(() => {});
}

/** "31/12/1990" → "1990-12-31", or null if not a real past date. */
export function parseBirthDate(input: string): string | null {
  const m = input.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  const valid = date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
  if (!valid || y < 1900 || date > new Date()) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Formats digits as DD/MM/AAAA while typing. */
export function maskDate(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}
