import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { market } from '@/markets';
import { ensureUser, supabase } from './supabase';

// A creator's free Premium. The link is https://donacida.app/?premium=CODE (or the Mexico host).
// The code is kept until redeem (so onboarding can finish first) and then forgotten.
// The server stores only a hash of it, and never talks to Stripe.
const CODE_KEY = 'premium_code_v1';
const NOTICE_KEY = 'premium_notice_v1';

const COPY = {
  'pt-BR': {
    granted: 'Pronto! Você ganhou o Premium por 3 meses.',
    invalid: 'Esse código não vale. Confere se copiou certinho.',
    used: 'Esse código já foi usado.',
    expired: 'Esse código já venceu.',
  },
  'es-MX': {
    granted: 'Listo. Tienes Premium por 3 meses.',
    invalid: 'Ese código no sirve. Revisa que lo copiaste completo.',
    used: 'Ese código ya se usó.',
    expired: 'Ese código ya venció.',
  },
} as const;

const text = () => COPY[market.id.startsWith('es') ? 'es-MX' : 'pt-BR'];

/** Brazil's success line. Kept so existing comparisons stay valid; prefer isCompGrantedNotice. */
export const COMP_GRANTED = COPY['pt-BR'].granted;

export function isCompGrantedNotice(message: string) {
  return message === COPY['pt-BR'].granted || message === COPY['es-MX'].granted;
}

const CODE_RE = /^[a-z0-9]{8,64}$/;
const TERMINAL = new Set(['ok', 'invalid', 'used', 'expired']);

export type CompResult = { ok: boolean; message: string };

function normalize(input: string): string | null {
  let raw = input.trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) {
    try {
      raw = new URL(raw).searchParams.get('premium') ?? '';
    } catch {
      return null;
    }
  }
  const code = raw.trim().toLowerCase();
  return CODE_RE.test(code) ? code : null;
}

function messageFor(status: string, until: string | null): string | null {
  const t = text();
  if (status === 'ok') {
    // The same account can redeem again. If the 3 months are already over, say so.
    if (until && new Date(until).getTime() <= Date.now()) return t.expired;
    return t.granted;
  }
  if (status === 'invalid') return t.invalid;
  if (status === 'used') return t.used;
  if (status === 'expired') return t.expired;
  return null;
}

async function callRedeem(code: string): Promise<CompResult & { status: string }> {
  const { data, error } = await supabase.rpc('redeem_creator_comp', { p_code: code });
  if (error) throw error;
  const row = (data ?? {}) as { status?: string; until?: string | null };
  const status = row.status ?? '';
  const message = messageFor(status, row.until ?? null);
  if (!message) throw new Error(status || 'redeem');
  return { ok: isCompGrantedNotice(message), status, message };
}

/** Reads ?premium= on launch, remembers a real code, and takes it off the address bar. */
export async function capturePremiumParam(): Promise<void> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const u = new URL(window.location.href);
  if (!u.searchParams.has('premium')) return;
  const code = normalize(u.searchParams.get('premium') ?? '');
  u.searchParams.delete('premium');
  window.history.replaceState(null, '', u.pathname + (u.search ? u.search : '') + u.hash);
  if (code) await AsyncStorage.setItem(CODE_KEY, code).catch(() => {});
  else await AsyncStorage.setItem(NOTICE_KEY, text().invalid).catch(() => {});
}

/**
 * Redeems a code saved from the link, once this install has an account.
 * Returns the message to show (including one saved from an earlier visit), or null.
 * A network failure keeps the code so the next open can try again.
 */
export async function redeemStoredPremium(): Promise<string | null> {
  const code = await AsyncStorage.getItem(CODE_KEY).catch(() => null);
  if (code) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.user) {
      try {
        const result = await callRedeem(code);
        if (TERMINAL.has(result.status)) await AsyncStorage.removeItem(CODE_KEY).catch(() => {});
        await AsyncStorage.setItem(NOTICE_KEY, result.message).catch(() => {});
        return result.message;
      } catch {
        return AsyncStorage.getItem(NOTICE_KEY).catch(() => null);
      }
    }
  }
  return AsyncStorage.getItem(NOTICE_KEY).catch(() => null);
}

/** Ajustes: "Tenho um código". Throws only when the request itself fails. */
export async function redeemPremiumCode(raw: string): Promise<CompResult> {
  const code = normalize(raw);
  if (!code) return { ok: false, message: text().invalid };
  await ensureUser();
  const result = await callRedeem(code);
  const stored = await AsyncStorage.getItem(CODE_KEY).catch(() => null);
  if (stored === code && TERMINAL.has(result.status)) await AsyncStorage.removeItem(CODE_KEY).catch(() => {});
  return { ok: result.ok, message: result.message };
}

export async function clearCompNotice(): Promise<void> {
  await AsyncStorage.removeItem(NOTICE_KEY).catch(() => {});
}
