// Privacy-friendly per-IP cap for free/anonymous AI readings. Raw IPs are hashed
// here and never written to Postgres. Fail open on a missing header or RPC error.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { QUESTION_CREDITS, SPECIAL_BUNDLE, type Plan } from './grant.ts';

export const RATE_LIMIT_ERROR = 'rate';

const APP_SALT = 'oraculo-reading-ip-v1';
// Defaults are sized for carrier CGNAT (many Mexican phones share one public IP).
// READING_IP_* env vars still override these numbers.
const BURST_PER_MIN = Number(Deno.env.get('READING_IP_BURST_PER_MIN') ?? '60');
const PER_HOUR = Number(Deno.env.get('READING_IP_PER_HOUR') ?? '400');
const PER_DAY = Number(Deno.env.get('READING_IP_PER_DAY') ?? '2000');

const QUESTION_PACKS: Plan[] = ['reading1', 'readings3', 'questions3'];
const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const IPV6 = /^[0-9a-f:]+$/i;

export type PaidAccess = {
  premium: boolean;
  bonusQuestions: number;
  giftSpecials: number;
  unusedPurchasedSpecials: number;
  boughtQuestionPack: boolean;
  boughtSpecialsPack: boolean;
};

export type RateRpc = (
  ipHash: string,
  limits: { burst: number; hour: number; day: number },
) => Promise<{ data: unknown; error: { message?: string } | null }>;

function salt(): string {
  const fromEnv = (Deno.env.get('IP_HASH_SALT') ?? Deno.env.get('IP_HASH_PEPPER') ?? '').trim();
  return fromEnv || APP_SALT;
}

function stripMapped(ip: string): string {
  const trimmed = ip.trim().replace(/^\[|\]$/g, '');
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(trimmed);
  return mapped ? mapped[1] : trimmed;
}

function isIp(value: string): boolean {
  const ip = stripMapped(value);
  if (IPV4.test(ip)) return ip.split('.').every((p) => Number(p) <= 255);
  return ip.includes(':') && IPV6.test(ip) && ip.length <= 45;
}

/** Client IP from Cloudflare / proxy headers. */
export function clientIp(req: Request): string | null {
  const candidates = [
    req.headers.get('cf-connecting-ip'),
    req.headers.get('x-real-ip'),
    req.headers.get('x-forwarded-for')?.split(',')[0],
    req.headers.get('true-client-ip'),
  ];
  for (const raw of candidates) {
    const ip = raw ? stripMapped(raw) : '';
    if (ip && isIp(ip)) return ip.toLowerCase();
  }
  return null;
}

export async function hashIp(ip: string, pepper = salt()): Promise<string> {
  const bytes = new TextEncoder().encode(`${pepper}:${ip}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function envLimit(n: number, fallback: number): number {
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export function readingRateLimits() {
  return {
    burst: envLimit(BURST_PER_MIN, 60),
    hour: envLimit(PER_HOUR, 400),
    day: envLimit(PER_DAY, 2000),
  };
}

/**
 * Paid users skip the per-IP cap completely: Premium (Play, Stripe, Pix/annual pass),
 * creator comps, unused purchased specials, and remaining paid question/special packs.
 * Invite/streak bonus questions and streak gift specials stay on the free path.
 */
export function paidUserBypassesIpRateLimit(access: PaidAccess): boolean {
  if (access.premium) return true;
  if (access.unusedPurchasedSpecials > 0) return true;
  if (access.boughtQuestionPack && access.bonusQuestions > 0) return true;
  if (access.boughtSpecialsPack && access.giftSpecials > 0) return true;
  return false;
}

export function questionPackCredits(plans: string[]): number {
  return plans.reduce((n, plan) => n + (QUESTION_CREDITS[plan as Plan] ?? 0), 0);
}

export function specialsPackCredits(plans: string[]): number {
  return plans.filter((plan) => plan === 'specials3').length * SPECIAL_BUNDLE;
}

export type RateHit = { retryAfter: number };

export type RateCheck = { hit: RateHit | null; counted: boolean };

/** counted is true only when the RPC actually incremented this IP. Fail-open never counts. */
export async function checkReadingIpRateDetailed(
  req: Request,
  rpc: RateRpc,
): Promise<RateCheck> {
  try {
    const ip = clientIp(req);
    if (!ip) {
      console.warn('reading ip rate: missing client IP, allowing');
      return { hit: null, counted: false };
    }
    const ipHash = await hashIp(ip);
    const { data, error } = await rpc(ipHash, readingRateLimits());
    if (error) {
      console.warn('reading ip rate: rpc failed, allowing', error.message ?? error);
      return { hit: null, counted: false };
    }
    const row = data as { allowed?: boolean; retry_after?: number; skipped?: boolean } | null;
    if (row && row.allowed === false) {
      return { hit: { retryAfter: Math.max(1, Number(row.retry_after) || 60) }, counted: false };
    }
    return { hit: null, counted: row?.allowed === true && row.skipped !== true };
  } catch (e) {
    console.warn('reading ip rate: unexpected error, allowing', e);
    return { hit: null, counted: false };
  }
}

/** null = allow (including fail-open). A hit means this IP is over the free cap. */
export async function checkReadingIpRate(
  req: Request,
  rpc: RateRpc,
): Promise<RateHit | null> {
  return (await checkReadingIpRateDetailed(req, rpc)).hit;
}

export function readingIpRateRpc(db: SupabaseClient): RateRpc {
  return async (ipHash, limits) => {
    const { data, error } = await db.rpc('check_reading_ip_rate', {
      p_ip_hash: ipHash,
      p_burst: limits.burst,
      p_hour: limits.hour,
      p_day: limits.day,
    });
    return { data, error };
  };
}

/** Undo one counted hit after a failed AI call. Fail open: a refund error never blocks the reply. */
export async function refundReadingIpRate(req: Request, db: SupabaseClient): Promise<void> {
  try {
    const ip = clientIp(req);
    if (!ip) return;
    const ipHash = await hashIp(ip);
    const { error } = await db.rpc('refund_reading_ip_rate', { p_ip_hash: ipHash });
    if (error) console.warn('reading ip rate: refund failed', error.message ?? error);
  } catch (e) {
    console.warn('reading ip rate: refund failed', e);
  }
}
