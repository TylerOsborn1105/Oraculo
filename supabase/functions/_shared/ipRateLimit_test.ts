import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  checkReadingIpRate,
  checkReadingIpRateDetailed,
  clientIp,
  hashIp,
  paidUserBypassesIpRateLimit,
  questionPackCredits,
  readingRateLimits,
  specialsPackCredits,
  type PaidAccess,
} from './ipRateLimit.ts';

function req(headers: Record<string, string>) {
  return new Request('https://example.test/reading', { method: 'POST', headers });
}

const free: PaidAccess = {
  premium: false,
  bonusQuestions: 1,
  giftSpecials: 1,
  unusedPurchasedSpecials: 0,
  boughtQuestionPack: false,
  boughtSpecialsPack: false,
};

Deno.test('clientIp prefers cf-connecting-ip', () => {
  assertEquals(
    clientIp(req({
      'cf-connecting-ip': '203.0.113.10',
      'x-real-ip': '192.0.2.9',
      'x-forwarded-for': '198.51.100.1, 192.0.2.1',
    })),
    '203.0.113.10',
  );
});

Deno.test('clientIp uses x-real-ip before x-forwarded-for', () => {
  assertEquals(
    clientIp(req({
      'x-real-ip': '192.0.2.44',
      'x-forwarded-for': '198.51.100.20, 192.0.2.1',
    })),
    '192.0.2.44',
  );
});

Deno.test('clientIp uses the first x-forwarded-for hop', () => {
  assertEquals(
    clientIp(req({ 'x-forwarded-for': ' 198.51.100.20 , 192.0.2.1' })),
    '198.51.100.20',
  );
});

Deno.test('clientIp ignores junk and missing headers', () => {
  assertEquals(clientIp(req({ 'cf-connecting-ip': 'not-an-ip' })), null);
  assertEquals(clientIp(req({})), null);
});

Deno.test('clientIp accepts IPv6 and IPv4-mapped IPv6', () => {
  assertEquals(clientIp(req({ 'cf-connecting-ip': '2001:db8::1' })), '2001:db8::1');
  assertEquals(clientIp(req({ 'x-real-ip': '::ffff:203.0.113.8' })), '203.0.113.8');
});

Deno.test('hashIp is stable SHA-256 hex and never echoes the IP', async () => {
  const a = await hashIp('203.0.113.10', 'test-salt');
  const b = await hashIp('203.0.113.10', 'test-salt');
  const c = await hashIp('203.0.113.11', 'test-salt');
  assertEquals(a, b);
  assertEquals(a.length, 64);
  assertEquals(/^[0-9a-f]{64}$/.test(a), true);
  assertEquals(a === c, false);
  assertEquals(a.includes('203.0.113.10'), false);
});

Deno.test('paid users bypass: premium, comps, unused specials, remaining packs', () => {
  assertEquals(paidUserBypassesIpRateLimit({ ...free, premium: true }), true);
  assertEquals(paidUserBypassesIpRateLimit({ ...free, unusedPurchasedSpecials: 1 }), true);
  assertEquals(paidUserBypassesIpRateLimit({ ...free, boughtQuestionPack: true, bonusQuestions: 2 }), true);
  assertEquals(paidUserBypassesIpRateLimit({ ...free, boughtSpecialsPack: true, giftSpecials: 3 }), true);
});

Deno.test('free and gifted credits stay rate-limited', () => {
  assertEquals(paidUserBypassesIpRateLimit(free), false);
  assertEquals(paidUserBypassesIpRateLimit({ ...free, bonusQuestions: 0, giftSpecials: 0 }), false);
  assertEquals(paidUserBypassesIpRateLimit({ ...free, boughtQuestionPack: true, bonusQuestions: 0 }), false);
  assertEquals(paidUserBypassesIpRateLimit({ ...free, boughtSpecialsPack: true, giftSpecials: 0 }), false);
});

Deno.test('pack credit helpers count paid grants only', () => {
  assertEquals(questionPackCredits(['reading1', 'readings3', 'questions3', 'special']), 7);
  assertEquals(specialsPackCredits(['specials3', 'specials3', 'special']), 6);
});

Deno.test('missing IP fails open', async () => {
  let called = false;
  const hit = await checkReadingIpRate(req({}), async () => {
    called = true;
    return { data: { allowed: false, retry_after: 9 }, error: null };
  });
  assertEquals(hit, null);
  assertEquals(called, false);
});

Deno.test('RPC error fails open', async () => {
  const hit = await checkReadingIpRate(req({ 'cf-connecting-ip': '203.0.113.10' }), async () => {
    return { data: null, error: { message: 'boom' } };
  });
  assertEquals(hit, null);
});

Deno.test('RPC throw fails open', async () => {
  const hit = await checkReadingIpRate(req({ 'cf-connecting-ip': '203.0.113.10' }), async () => {
    throw new Error('network');
  });
  assertEquals(hit, null);
});

Deno.test('over-limit RPC returns a 429 hit', async () => {
  const hit = await checkReadingIpRate(req({ 'cf-connecting-ip': '203.0.113.10' }), async (hash) => {
    assertEquals(hash.length, 64);
    assertEquals(hash.includes('203.0.113.10'), false);
    return { data: { allowed: false, retry_after: 17 }, error: null };
  });
  assertEquals(hit, { retryAfter: 17 });
});

Deno.test('allowed RPC lets the reading proceed', async () => {
  const hit = await checkReadingIpRate(req({ 'x-real-ip': '192.0.2.8' }), async () => {
    return { data: { allowed: true }, error: null };
  });
  assertEquals(hit, null);
});

Deno.test('defaults are loosened for carrier CGNAT and still env-overridable', () => {
  const limits = readingRateLimits();
  assertEquals(limits.burst >= 60, true);
  assertEquals(limits.hour >= 400, true);
  assertEquals(limits.day >= 2000, true);
});

Deno.test('a successful allow is counted so a later AI failure can refund it', async () => {
  const rate = await checkReadingIpRateDetailed(req({ 'cf-connecting-ip': '203.0.113.10' }), async () => {
    return { data: { allowed: true }, error: null };
  });
  assertEquals(rate, { hit: null, counted: true });
});

Deno.test('fail-open is not counted', async () => {
  const rate = await checkReadingIpRateDetailed(req({}), async () => {
    return { data: { allowed: true }, error: null };
  });
  assertEquals(rate, { hit: null, counted: false });
});
