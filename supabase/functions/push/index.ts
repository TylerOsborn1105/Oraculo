// POST /functions/v1/push — web push notifications for every web platform.
// Body (user, with the app's session JWT):
//   { action: 'key' }                                  → { key } VAPID public key
//   { action: 'subscribe', subscription, market, timeZone, platform }
//   { action: 'unsubscribe', endpoint }
// Body (scheduler, header x-cron-key): { action: 'run' } — runs hourly; sends what is due in each person's local time.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { PUSH, seasonFor, type PushCopy } from '../_shared/push.ts';
import { eveningReminderTarget, shouldSendPairWait } from '../_shared/pushTarget.ts';
import { calendarDateInTz, daysBetween, isDay2OrLater, secondQuestionUnlocked } from '../_shared/returnQuestion.ts';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
const CONTACT = 'mailto:donacida.app@gmail.com';

async function config(key: string): Promise<string | null> {
  const { data } = await supabase.from('push_config').select('value').eq('key', key).maybeSingle();
  return data?.value ?? null;
}

/** VAPID keys are created once, here, and never leave the backend (except the public half). */
async function vapid(): Promise<{ publicKey: string; privateKey: string }> {
  let pub = await config('vapid_public');
  let priv = await config('vapid_private');
  if (!pub || !priv) {
    const k = webpush.generateVAPIDKeys();
    await supabase.from('push_config').upsert([{ key: 'vapid_public', value: k.publicKey }, { key: 'vapid_private', value: k.privateKey }], { onConflict: 'key', ignoreDuplicates: true });
    pub = await config('vapid_public');
    priv = await config('vapid_private');
  }
  return { publicKey: pub!, privateKey: priv! };
}

function local(tz: string, at = new Date()) {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
        .formatToParts(at).map((p) => [p.type, p.value]),
    );
    return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
  } catch {
    return local('America/Sao_Paulo', at);
  }
}

function addDays(date: string, n: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function pick(lines: string[], name: string | null, seed: string) {
  const usable = name ? lines : lines.filter((l) => !l.includes('{name}'));
  const list = usable.length ? usable : lines;
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return list[h % list.length].replace('{name}', name ?? '').replace(/^,\s*/, '');
}

type Sub = { endpoint: string; user_id: string; p256dh: string; auth: string; market: string; time_zone: string; failures: number };
type Prof = {
  user_id: string; first_name: string | null; birth_date: string | null; daily_date: string | null; streak: number | null;
  gift_specials: number | null; created_at: string; streak_save_on: string | null; streak_partner: string | null;
  free_questions_used: number | null; pwa_installed_at: string | null; last_seen_at: string | null; year_card_reading_id: string | null;
};
type Msg = { kind: string; body: string; url: string };

const PUSH_CONCURRENCY = 20;

async function sendOne(s: Sub, payload: string): Promise<boolean> {
  try {
    await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 6 * 3600 });
    if (s.failures) await supabase.from('push_subscriptions').update({ failures: 0 }).eq('endpoint', s.endpoint);
    return true;
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 404 || code === 410) await supabase.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
    else await supabase.from('push_subscriptions').update({ failures: s.failures + 1 }).eq('endpoint', s.endpoint);
    return false;
  }
}

async function sendTo(subs: Sub[], copy: PushCopy, msg: Msg) {
  const payload = JSON.stringify({ title: copy.title, body: msg.body, url: msg.url, tag: msg.kind });
  let ok = 0;
  for (let i = 0; i < subs.length; i += PUSH_CONCURRENCY) {
    const chunk = subs.slice(i, i + PUSH_CONCURRENCY);
    const results = await Promise.allSettled(chunk.map((s) => sendOne(s, payload)));
    for (const r of results) if (r.status === 'fulfilled' && r.value) ok++;
  }
  return ok;
}

async function run() {
  const keys = await vapid();
  webpush.setVapidDetails(CONTACT, keys.publicKey, keys.privateKey);
  const now = new Date();

  // Everyone with at least one browser subscribed.
  const subs: Sub[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await supabase.from('push_subscriptions').select('*').lt('failures', 10).range(from, from + 999);
    subs.push(...((data ?? []) as Sub[]));
    if (!data || data.length < 1000) break;
  }
  const byUser = new Map<string, Sub[]>();
  for (const s of subs) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);
  const users = [...byUser.keys()];
  if (!users.length) return { users: 0, sent: 0 };

  const profiles = new Map<string, Prof>();
  for (let i = 0; i < users.length; i += 300) {
    const { data } = await supabase.from('profiles')
      .select('user_id, first_name, birth_date, daily_date, streak, gift_specials, created_at, streak_save_on, streak_partner, free_questions_used, pwa_installed_at, last_seen_at, year_card_reading_id').in('user_id', users.slice(i, i + 300));
    for (const p of (data ?? []) as Prof[]) profiles.set(p.user_id, p);
  }

  // Friends who arrived through someone's link since the last run → tell the inviter right away.
  const { data: fresh } = await supabase.from('profiles').select('invited_by, first_name')
    .gte('invite_rewarded_at', new Date(now.getTime() - 65 * 60000).toISOString()).not('invited_by', 'is', null);
  const invites = new Map<string, string | null>();
  for (const f of fresh ?? []) if (f.invited_by) invites.set(f.invited_by, f.first_name);

  // Yearly card trials that bill tomorrow (bought 2–3 days ago).
  const { data: trials } = await supabase.from('web_purchases').select('user_id').eq('plan', 'yearly')
    .gte('created_at', new Date(now.getTime() - 72 * 3600000).toISOString()).lte('created_at', new Date(now.getTime() - 48 * 3600000).toISOString());
  const trialUsers = new Set((trials ?? []).map((t) => t.user_id));

  // Recent sends, for the "not too often" rules.
  const { data: recent } = await supabase.from('push_log').select('user_id, kind, local_date')
    .in('kind', ['gift', 'winback', 'pair_wait', 'day2']).gte('sent_at', new Date(now.getTime() - 14 * 86400000).toISOString());
  const lastSent = new Map<string, string>();
  for (const r of recent ?? []) {
    const k = `${r.user_id}:${r.kind}`;
    if (!lastSent.has(k) || lastSent.get(k)! < r.local_date) lastSent.set(k, r.local_date);
  }

  const partnerIds = [...new Set([...profiles.values()].map((p) => p.streak_partner).filter((id): id is string => !!id))];
  const partners = new Map<string, { daily_date: string | null; first_name: string | null }>();
  for (let i = 0; i < partnerIds.length; i += 300) {
    const { data } = await supabase.from('profiles')
      .select('user_id, daily_date, first_name').in('user_id', partnerIds.slice(i, i + 300));
    for (const row of data ?? []) partners.set(row.user_id, { daily_date: row.daily_date, first_name: row.first_name });
  }

  const jobs: { subs: Sub[]; copy: PushCopy; msg: Msg }[] = [];
  for (const [userId, userSubs] of byUser) {
    const sub = userSubs[userSubs.length - 1];
    const copy = PUSH[sub.market] ?? PUSH['pt-BR'];
    const p = profiles.get(userId);
    const name = p?.first_name?.split(' ')[0] ?? null;
    const { date, hour } = local(sub.time_zone, now);
    const openedToday = p?.daily_date === date;
    const seed = `${userId}${date}`;
    let msg: Msg | null = null;

    if (invites.has(userId) && hour >= 8 && hour <= 22) {
      msg = { kind: 'invite', body: copy.invite(invites.get(userId) ?? null), url: '/' };
    } else if (hour === 8 && p && isDay2OrLater(p.created_at, date, sub.time_zone)
      && secondQuestionUnlocked({ createdAt: p.created_at, pwaInstalledAt: p.pwa_installed_at, today: date, timeZone: sub.time_zone })
      && (p.free_questions_used ?? 0) < 2
      && !lastSent.get(`${userId}:day2`)) {
      msg = { kind: 'day2', body: copy.day2(name), url: '/ask' };
    } else if (hour === 8 && !openedToday) {
      const birthday = p?.birth_date && p.birth_date.slice(5) === date.slice(5);
      const season = seasonFor(sub.market, date);
      if (birthday) msg = { kind: 'birthday', body: copy.birthday(name), url: '/special/ano' };
      else if (season && copy.seasons[season]) msg = { kind: `season_${season}`, ...copy.seasons[season] };
      else msg = { kind: 'daily', body: pick(copy.daily, name, seed), url: '/' };
    } else if (hour === 10 && trialUsers.has(userId)) {
      msg = { kind: 'trial', body: copy.trial, url: '/settings' };
    } else if (hour === 13 && (p?.gift_specials ?? 0) > 0) {
      const last = lastSent.get(`${userId}:gift`);
      if (!last || last <= addDays(date, -3)) msg = { kind: 'gift', body: copy.gift, url: '/' };
    } else if (hour === 18 && p) {
      const lastSeenRaw = p.last_seen_at ?? p.daily_date ?? p.created_at;
      const lastSeen = lastSeenRaw.length >= 10 && lastSeenRaw[4] === '-' && lastSeenRaw.length === 10
        ? lastSeenRaw
        : calendarDateInTz(lastSeenRaw, sub.time_zone);
      const last = lastSent.get(`${userId}:winback`);
      if (daysBetween(lastSeen, date) >= 3 && (!last || last <= addDays(date, -14))) {
        const yearPath = sub.market.startsWith('es') ? '/carta-de-2027' : '/carta-2027';
        const secondOpen = secondQuestionUnlocked({
          createdAt: p.created_at, pwaInstalledAt: p.pwa_installed_at, today: date, timeZone: sub.time_zone,
        }) && (p.free_questions_used ?? 0) < 2;
        if (!p.year_card_reading_id) msg = { kind: 'winback', body: copy.winbackYear(name), url: yearPath };
        else if (secondOpen) msg = { kind: 'winback', body: copy.winbackQuestion(name), url: '/ask' };
        else msg = { kind: 'winback', body: pick(copy.winback, name, seed), url: '/' };
      }
    }
    if (!msg && p?.streak_partner && partners.has(p.streak_partner)) {
      const partner = partners.get(p.streak_partner)!;
      const already = lastSent.get(`${userId}:pair_wait`) === date;
      if (shouldSendPairWait({
        meToday: openedToday,
        partnerToday: partner.daily_date === date,
        hour,
        alreadySentToday: already,
        hasPush: true,
      })) {
        msg = { kind: 'pair_wait', body: copy.pairWait(partner.first_name?.split(' ')[0] ?? null), url: '/' };
      }
    }
    if (!msg && hour === 20 && !openedToday && p) {
      const evening = eveningReminderTarget({
        dailyDate: p.daily_date,
        streak: p.streak ?? 0,
        lastSave: p.streak_save_on,
      }, date);
      if (evening.send) {
        msg = evening.giftTomorrow
          ? { kind: 'evening', body: copy.giftSoon, url: '/' }
          : evening.liveStreak >= 2
            ? { kind: 'evening', body: copy.streak(evening.liveStreak), url: '/' }
            : { kind: 'evening', body: pick(copy.evening, name, seed), url: '/' };
      }
    }
    if (!msg) continue;

    // Claim the slot first: the unique index makes overlapping runs harmless.
    const { error } = await supabase.from('push_log').insert({ user_id: userId, kind: msg.kind, local_date: date });
    if (error) continue;
    jobs.push({ subs: userSubs, copy, msg });
  }

  let sent = 0;
  for (let i = 0; i < jobs.length; i += PUSH_CONCURRENCY) {
    const chunk = jobs.slice(i, i + PUSH_CONCURRENCY);
    const results = await Promise.allSettled(chunk.map((job) => sendTo(job.subs, job.copy, job.msg)));
    for (const r of results) if (r.status === 'fulfilled') sent += r.value;
  }
  return { users: users.length, sent };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }

  try {
    if (body.action === 'run') {
      const expected = await config('cron_key');
      if (!expected || req.headers.get('x-cron-key') !== expected) return json({ error: 'forbidden' }, 403);
      return json(await run());
    }

    const jwt = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
    const { data: auth } = await supabase.auth.getUser(jwt);
    const user = auth?.user;
    if (!user) return json({ error: 'auth' }, 401);

    if (body.action === 'key') return json({ key: (await vapid()).publicKey });

    if (body.action === 'subscribe') {
      const sub = body.subscription as { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | undefined;
      if (!sub?.endpoint?.startsWith('https://') || !sub.keys?.p256dh || !sub.keys?.auth) return json({ error: 'bad_request' }, 400);
      const market = typeof body.market === 'string' && PUSH[body.market] ? body.market : 'pt-BR';
      const tz = typeof body.timeZone === 'string' && body.timeZone.length < 64 ? body.timeZone : 'America/Sao_Paulo';
      const { error } = await supabase.from('push_subscriptions').upsert({
        endpoint: sub.endpoint, user_id: user.id, p256dh: sub.keys.p256dh, auth: sub.keys.auth, market, time_zone: tz,
        platform: typeof body.platform === 'string' ? body.platform.slice(0, 40) : null, failures: 0, updated_at: new Date().toISOString(),
      });
      return json({ ok: !error }, error ? 500 : 200);
    }

    if (body.action === 'unsubscribe') {
      if (typeof body.endpoint === 'string') {
        await supabase.from('push_subscriptions').delete().eq('endpoint', body.endpoint).eq('user_id', user.id);
      }
      return json({ ok: true });
    }

    if (body.action === 'test') {
      const keys = await vapid();
      webpush.setVapidDetails(CONTACT, keys.publicKey, keys.privateKey);
      const { data } = await supabase.from('push_subscriptions').select('*').eq('user_id', user.id);
      const copy = PUSH[(data?.[0]?.market as string) ?? 'pt-BR'] ?? PUSH['pt-BR'];
      const ok = await sendTo((data ?? []) as Sub[], copy, { kind: 'test', body: pick(copy.daily, null, String(Date.now())), url: '/' });
      return json({ ok });
    }

    return json({ error: 'bad_request' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: 'generic' }, 500);
  }
});
