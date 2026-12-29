// POST /functions/v1/reading
// Body: { kind: 'daily' | 'ask' | 'special' | 'year', market: 'pt-BR', deck?: 'tarot' | 'cigano', question?: string, specialId?: string }
// Draws cards server-side, enforces free/premium limits, and asks Claude for the reading.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { CARD_NAMES } from '../_shared/cardNames.ts';
import { DECKS } from '../_shared/decks.ts';
import {
  checkReadingIpRateDetailed,
  paidUserBypassesIpRateLimit,
  questionPackCredits,
  RATE_LIMIT_ERROR,
  readingIpRateRpc,
  refundReadingIpRate,
  specialsPackCredits,
} from '../_shared/ipRateLimit.ts';
import { CRISIS_RE, MARKETS, RULES, type Deck, type ServerMarket } from '../_shared/markets.ts';
import { US_CRISIS_INSTRUCTION, US_CRISIS_REPLY } from '../_shared/crisisUs.ts';
import { isUsVisitor, visitorCountry } from '../_shared/visitor.ts';
import { genderUnknown, systemBlocks } from '../_shared/prompt.ts';
import { enforcePetNames, petNameInstruction, planPetName, type PetNamePlan } from '../_shared/petNames.ts';
import { askTask, dailyTask, specialTask, yearCardTask, yearForecastTask } from '../_shared/readingTasks.ts';
import {
  freeLeftOf,
  freeQuestionLimit,
  secondQuestionState,
  secondQuestionUnlocked,
  todayInTz,
} from '../_shared/returnQuestion.ts';
import { nextShared, type SharedSnap } from '../_shared/sharedStreak.ts';
import { applyPersonalDraw, giftForDay, livePersonalStreak, nextGiftAfter, saveAvailable, shiftDate } from '../_shared/streakSave.ts';
import { makeLiveDeltaSink, sseEncode, type LiveDeltaSink } from '../_shared/sseDelta.ts';
import { secret, webStatus } from '../_shared/web.ts';
import { resolvePriceCohort } from '../_shared/priceCohort.ts';

const FREE_QUESTIONS = Number(Deno.env.get('FREE_QUESTIONS') ?? '1');
const PREMIUM_DAILY_CAP = Number(Deno.env.get('PREMIUM_DAILY_CAP') ?? '40');
const MODEL = Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-haiku-5-5';
// Optional smarter fast tier for the first free question, the 2027 card, and paid specials.
// Unset: same Haiku as everything else, so a missing model never blocks a reading.
const QUALITY_MODEL = Deno.env.get('ANTHROPIC_QUALITY_MODEL') ?? MODEL;
const ENTITLEMENT = Deno.env.get('REVENUECAT_ENTITLEMENT') ?? 'premium';
// Invites: the friend gets a bonus question on arrival; the inviter gets a special reading once she finishes
// her first reading. Capped so a pile of throwaway accounts can't farm free readings.
const INVITE_REWARDS_PER_30_DAYS = 10;
const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function newCode() {
  const bytes = new Uint8Array(7);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

async function ensureInviteCode(userId: string, current: string | null | undefined): Promise<string> {
  if (current) return current;
  for (let i = 0; i < 5; i++) {
    const code = newCode();
    const { error } = await supabase.from('profiles').update({ invite_code: code }).eq('user_id', userId).is('invite_code', null);
    if (!error) {
      const { data } = await supabase.from('profiles').select('invite_code').eq('user_id', userId).single();
      if (data?.invite_code) return data.invite_code;
    }
  }
  return '';
}

/** Called after an invited person's first reading: reward the inviter once. */
async function rewardInviter(profile: { user_id: string; invited_by?: string | null; invite_rewarded_at?: string | null }) {
  if (!profile.invited_by || profile.invite_rewarded_at) return;
  await supabase.rpc('reward_inviter_once', {
    p_invitee: profile.user_id,
    p_inviter: profile.invited_by,
    p_cap: INVITE_REWARDS_PER_30_DAYS,
  });
}

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body: unknown, status = 200, extra?: Record<string, string>) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', ...extra } });
}

const SSE_HEADERS = {
  ...CORS,
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
};

/** Stream a live reading. Persistence and refunds stay inside `run`. */
function sseResponse(run: (send: (event: string, data: unknown) => void) => Promise<void>) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(sseEncode(event, data)));
      };
      try {
        await run(send);
      } catch (e) {
        console.error('reading stream', e);
        const busy = e instanceof Error && e.name === 'BusyError';
        send('error', { error: busy ? 'busy' : 'generic' });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: SSE_HEADERS });
}

function rateLimited(m: ServerMarket, retryAfter: number) {
  return json({ error: RATE_LIMIT_ERROR, message: m.rateLimit }, 429, { 'Retry-After': String(retryAfter) });
}

/** Unused single-special purchases (Play + web). Pack credits live on gift_specials / bonus_questions. */
async function unusedPurchasedSpecials(userId: string, ent: Entitlements, market: ServerMarket): Promise<number> {
  const { data: paid } = await supabase.from('readings').select('special_id')
    .eq('user_id', userId).eq('kind', 'special').eq('paid', true);
  const used: Record<string, number> = {};
  for (const row of paid ?? []) {
    if (row.special_id) used[row.special_id] = (used[row.special_id] ?? 0) + 1;
  }
  let unused = 0;
  for (const [id, sp] of Object.entries(market.specials)) {
    const owned = (ent.purchases[sp.productId] ?? 0) + (ent.webSpecials[id] ?? 0);
    unused += Math.max(0, owned - (used[id] ?? 0));
  }
  return unused;
}

/**
 * Free/anonymous AI readings only. Paid users skip the cap. Lookup or RPC failures fail open
 * so a glitch never blocks a real person.
 */
async function enforceFreeIpRate(
  req: Request,
  userId: string,
  profile: { bonus_questions?: number | null; gift_specials?: number | null },
  market: ServerMarket,
  ent?: Entitlements,
): Promise<{ limited: Response | null; counted: boolean }> {
  try {
    const accessEnt = ent ?? await entitlements(userId);
    if (!accessEnt.premium) {
      const { data: packs, error: packErr } = await supabase.from('web_purchases').select('plan')
        .eq('user_id', userId).in('plan', ['reading1', 'readings3', 'questions3', 'specials3']);
      if (packErr) {
        console.warn('reading ip rate: purchase lookup failed, allowing', packErr.message);
        return { limited: null, counted: false };
      }
      const plans = (packs ?? []).map((row) => row.plan as string);
      const paid = paidUserBypassesIpRateLimit({
        premium: accessEnt.premium,
        bonusQuestions: profile.bonus_questions ?? 0,
        giftSpecials: profile.gift_specials ?? 0,
        unusedPurchasedSpecials: await unusedPurchasedSpecials(userId, accessEnt, market),
        boughtQuestionPack: questionPackCredits(plans) > 0,
        boughtSpecialsPack: specialsPackCredits(plans) > 0,
      });
      if (paid) return { limited: null, counted: false };
    } else {
      return { limited: null, counted: false };
    }
    const rate = await checkReadingIpRateDetailed(req, readingIpRateRpc(supabase));
    if (rate.hit) return { limited: rateLimited(market, rate.hit.retryAfter), counted: false };
    return { limited: null, counted: rate.counted };
  } catch (e) {
    console.warn('reading ip rate: access check failed, allowing', e);
    return { limited: null, counted: false };
  }
}

/**
 * Free daily card path: skip RevenueCat and paid-pack scans. A cheap web/comp
 * premium flag can still skip the IP cap; everyone else is counted by IP only.
 */
async function enforceDailyIpRate(
  req: Request,
  userId: string,
  market: ServerMarket,
): Promise<{ limited: Response | null; counted: boolean }> {
  try {
    const [{ data: ent }, { data: comps }] = await Promise.all([
      supabase.from('web_entitlements').select('premium_until').eq('user_id', userId).maybeSingle(),
      supabase.from('creator_comps').select('premium_until').eq('redeemed_by', userId).is('revoked_at', null)
        .gt('premium_until', new Date().toISOString()).limit(1),
    ]);
    const webPremium = !!(ent?.premium_until && new Date(ent.premium_until) > new Date())
      || !!(comps && comps.length);
    if (webPremium) return { limited: null, counted: false };
    const rate = await checkReadingIpRateDetailed(req, readingIpRateRpc(supabase));
    if (rate.hit) return { limited: rateLimited(market, rate.hit.retryAfter), counted: false };
    return { limited: null, counted: rate.counted };
  } catch (e) {
    console.warn('reading daily ip rate: access check failed, allowing', e);
    return { limited: null, counted: false };
  }
}

type Drawn = { key: string; en: string; reversed: boolean };

function draw(deck: Deck, n: number): Drawn[] {
  const pool = [...DECKS[deck]];
  const out: Drawn[] = [];
  const rand = new Uint32Array(n * 2);
  crypto.getRandomValues(rand);
  for (let i = 0; i < n; i++) {
    const card = pool.splice(rand[i * 2] % pool.length, 1)[0];
    // Reversals are a Tarot convention; the Baralho Cigano is read upright.
    const reversed = deck === 'tarot' && rand[i * 2 + 1] % 100 < 30;
    out.push({ ...card, reversed });
  }
  return out;
}

function todayIn(tz: string, offsetDays = 0) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(Date.now() + offsetDays * 86400000));
}

function questionLimitFor(profile: { created_at?: string | null; pwa_installed_at?: string | null }, today: string, tz: string) {
  return freeQuestionLimit(FREE_QUESTIONS, secondQuestionUnlocked({
    createdAt: profile.created_at,
    pwaInstalledAt: profile.pwa_installed_at,
    today,
    timeZone: tz,
  }));
}

/** What a streak day unlocks. Kept generous early (habit forming), sparse later. */
type Gift = 'question' | 'special';
function giftFor(day: number): Gift | null {
  return giftForDay(day);
}
function nextGift(day: number): { in: number; kind: Gift } | null {
  return nextGiftAfter(day);
}

function sharedPayload(name: string | null, snap: SharedSnap) {
  return {
    partnerName: name,
    streak: snap.streak,
    meToday: snap.meToday,
    partnerToday: snap.partnerToday,
    nudge: snap.nudge,
    waiting: snap.waiting,
    both: snap.both,
    broken: snap.broken,
    saved: snap.saved,
    saveAvailable: snap.saveAvailable,
    savePending: snap.savePending,
  };
}

function asSharedPayload(raw: unknown) {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  return {
    partnerName: (row.partnerName as string | null) ?? null,
    streak: Number(row.streak ?? 0),
    meToday: !!row.meToday,
    partnerToday: !!row.partnerToday,
    nudge: !!row.nudge,
    waiting: !!row.waiting,
    both: !!row.both,
    broken: !!row.broken,
    saved: !!row.saved,
    saveAvailable: row.saveAvailable !== false,
    savePending: !!row.savePending,
  };
}

/** Reconcile the joint streak. Writes at most once per day, when both cards exist for today. */
async function sharedFor(
  userId: string,
  partnerId: string | null | undefined,
  today: string,
  yesterday: string,
  meToday: boolean,
  dayBefore: string,
) {
  if (!partnerId) return null;
  const { data: locked, error: rpcErr } = await supabase.rpc('reconcile_shared_streak', {
    p_user_id: userId, p_today: today, p_yesterday: yesterday, p_day_before: dayBefore,
  });
  if (!rpcErr && locked) return asSharedPayload(locked);

  const { data: partner, error } = await supabase.from('profiles')
    .select('first_name, daily_date, shared_streak, shared_last, shared_save_on, streak_partner')
    .eq('user_id', partnerId).maybeSingle();
  if (error || !partner || partner.streak_partner !== userId) return null;
  const snap = nextShared({
    meToday,
    partnerToday: partner.daily_date === today,
    storedStreak: partner.shared_streak ?? 0,
    lastDate: partner.shared_last ?? null,
    today,
    yesterday,
    dayBefore,
    lastSave: partner.shared_save_on ?? null,
  });
  if (snap.write && snap.lastDate) {
    await supabase.from('profiles')
      .update({
        shared_streak: snap.streak,
        shared_last: snap.lastDate,
        ...(snap.saved ? { shared_save_on: today } : {}),
      })
      .in('user_id', [userId, partnerId]);
  }
  return sharedPayload(partner.first_name ?? null, snap);
}

/** Link two people who do not already have a streak partner. `rawCode` null means "whoever invited me". */
async function pairUsers(
  userId: string,
  mine: { streak_partner?: string | null; invited_by?: string | null },
  rawCode: string | null,
) {
  let otherId: string | null = null;
  let otherName: string | null = null;
  let otherPartner: string | null = null;
  if (rawCode === null) {
    if (!mine.invited_by || mine.invited_by === userId) return { ok: false, reason: 'unknown' };
    const { data } = await supabase.from('profiles').select('user_id, first_name, streak_partner').eq('user_id', mine.invited_by).maybeSingle();
    if (!data) return { ok: false, reason: 'unknown' };
    otherId = data.user_id;
    otherName = data.first_name ?? null;
    otherPartner = data.streak_partner ?? null;
  } else {
    if (!/^[a-z0-9]{5,12}$/.test(rawCode)) return { ok: false, reason: 'unknown' };
    const { data } = await supabase.from('profiles').select('user_id, first_name, streak_partner').eq('invite_code', rawCode).maybeSingle();
    if (!data) return { ok: false, reason: 'unknown' };
    if (data.user_id === userId) return { ok: false, reason: 'self' };
    otherId = data.user_id;
    otherName = data.first_name ?? null;
    otherPartner = data.streak_partner ?? null;
  }
  if (!otherId) return { ok: false, reason: 'unknown' };
  if (mine.streak_partner === otherId) return { ok: true, partnerName: otherName };
  if (mine.streak_partner && mine.streak_partner !== otherId) return { ok: false, reason: 'taken' };
  if (otherPartner && otherPartner !== userId) return { ok: false, reason: 'taken' };

  const { data: mineRow, error: mineErr } = await supabase.from('profiles')
    .update({ streak_partner: otherId }).eq('user_id', userId).is('streak_partner', null).select('user_id').maybeSingle();
  if (mineErr || !mineRow) return { ok: false, reason: 'taken' };

  const { data: otherRow, error: otherErr } = await supabase.from('profiles')
    .update({ streak_partner: userId }).eq('user_id', otherId).is('streak_partner', null).select('user_id').maybeSingle();
  if (otherErr || !otherRow) {
    await supabase.from('profiles').update({ streak_partner: null }).eq('user_id', userId).eq('streak_partner', otherId);
    return { ok: false, reason: 'taken' };
  }
  return { ok: true, partnerName: otherName };
}

type Entitlements = { premium: boolean; purchases: Record<string, number>; webSpecials: Record<string, number> };

/** Premium if either Google Play (via RevenueCat) or a web purchase (Stripe) says so. */
async function entitlements(userId: string): Promise<Entitlements> {
  const [play, web] = await Promise.all([playEntitlements(userId), webStatus(supabase, userId)]);
  return { premium: play.premium || web.premium, purchases: play.purchases, webSpecials: web.specials };
}

async function playEntitlements(userId: string): Promise<{ premium: boolean; purchases: Record<string, number> }> {
  const key = secret('REVENUECAT_SECRET_KEY');
  if (!key) return { premium: false, purchases: {} };
  const res = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  if (!res.ok) return { premium: false, purchases: {} };
  const { subscriber } = await res.json();
  const ent = subscriber?.entitlements?.[ENTITLEMENT];
  const premium = !!ent && (ent.expires_date === null || new Date(ent.expires_date) > new Date());
  const purchases: Record<string, number> = {};
  for (const [productId, list] of Object.entries(subscriber?.non_subscriptions ?? {})) {
    purchases[productId] = (list as unknown[]).length;
  }
  return { premium, purchases };
}

const anthropicKey = () => secret('ANTHROPIC_API_KEY');

/** Anthropic says it is rate limited (429) or overloaded (529): retried twice, then shown to the person as "busy". */
const BUSY_STATUSES = new Set([429, 529]);
const RETRY_WAITS_MS = [800, 2000];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
class BusyError extends Error {
  name = 'BusyError';
  constructor(public status: number) {
    super('anthropic busy ' + status);
  }
}

const DEFAULT_GENDER_CHECK =
  'Before you answer, check every sentence about the person: no gendered adjective or participle, no "sozinho/sozinha", "cansado/cansada", "sentir-se sozinho", "a si mesmo/mesma", "sola/solo", even if their question used one. Rewrite those parts with "você" / "tú" constructions. Also avoid gendered words about yourself together with the person: say "vamos olhar essas cartas", never "vamos olhar juntas" or "juntos". And never put a noun straight after "está" as if it were an adjective ("Você está cansaço" is wrong): say "o cansaço pesa" or "esperar tanto cansa".';

/** Common gendered words that would be about the person when we do not know their gender (pt-BR and es-MX). A net, not a full grammar check. */
const L = '(?<![\\p{L}])';
const END = '(?![\\p{L}])';
const GENDERED_SRC = (
  [
    L + '(?:si|você|voce|contigo|ti|tú|tu) (?:mesm|mism)[oa]s?' + END,
    L + '(?:sozinh|cansad|ansios|insegur|sobrecarregad|esgotad|frustrad|(?<!\\blo )perdid|iludid|apegad|magoad|desconfiad|estancad|aburrid|desanimad|decepcionad|preocupad|nervios|confus|abandonad|exaust|desamparad|(?<!\\b(?:duele|cuesta|extraño|extrañas|te quiero) )hart(?![oa]s? (?:trabajo|ganas|tiempo|años|veces|dinero|cosas|gente|rato))|ancorad|parad|pres|aprisionad|travad|bloquead|solitari|acolhid|valorizad|esquecid|rejeitad|ignorad|compreendid|culpad)[oa]s?' + END,
    L + '(?:estás|estas|te sientes|te sientas|eres|estar|sentirte|sentirse|te sentías|sientes) (?:muy |tan |medio |un poco )?(?:sol[oa]|cansad[oa]|hart[oa])' + END,
    L + '(?:(?:sentir-se|sentirse|sentirte|sentir|sente-se|te sientes|se sentir) (?:mais |muito |tão |tan )?(?:querid|amad|ouvid|vist|entendid|compreendid|acolhid|valorad)[oa]s?|(?:minha|meu|mi) querid[oa]s?|(?:(?<=\\b(?:vamos|vayamos|miremos|veamos|olhemos|estamos|estaremos|ficamos|eu e você,?|você e eu,?)(?: \\b\\p{L}+){0,4} )|(?<=(?:^|[.!?:;\\n]\\s{0,3}))(?=junt[oa]s,? (?:vamos|olhemos|vejamos)\\b))(?<!\\b(?:años|cartas|cartões|caminho|camino|tiempo|tempo|ustedes|vocês|ambos|ambas|los dos|las dos|planos|dois|duas) )junt[oa]s|n[óo]s (?:duas|dois)|(?:está|estar|estás|estava|ficou|fica|sente-se|sentir-se) (?:o |a )?(?:cansaço|cansancio|solidão|soledad|ansiedade|tristeza))' + END,
    // Spanish (es-MX) adjectives that change with gender, only when a linking verb ties them to the reader,
    // so nouns ("una lista") and adjectives about things ("un momento tranquilo") do not match.
    L + '(?:estás|estés|estar|estarías|sentirte|te sientes|te sientas|te sentías|quedarte|te quedas|te quedes|andas|andes|ponte|siéntate|siéntete|vas a estar|sigues|sigas|seguir|te tiene|te tienen|te tengan|te tenía|te mantiene|te mantienen|te mantenía|te mantenían|(?:podrías|podría|puedes) quedar) (?:(?:muy|tan|medio|un poco|m[aá]s|demasiado|totalmente|del todo|nada|bien|bastante|poco) )?(?:list[oa]|dispuest[oa]|enamorad[oa]|ilusionad[oa]|decidid[oa]|cerrad[oa]|abiert[oa]|tranquil[oa]|atrapad[oa]|escuchad[oa]|protegid[oa]|agotad[oa]|segur[oa]|c[oó]mod[oa]|distanciad[oa]|agobiad[oa]|preparad[oa]|superad[oa]|gastad[oa]|desbordad[oa]|quiet[oa]|atorad[oa]|encerrad[oa]|enter[oa]|librad[oa]|atad[oa]|paralizad[oa]|paralisad[oa]|concentrad[oa]|obligad[oa]|respetad[oa]|anclad[oa]|aferrad[oa]|detenid[oa])s?' + END,
    // adjective before the verb: "qué tan dispuesta estás"
    L + '(?:list[oa]|dispuest[oa]|enamorad[oa]|ilusionad[oa]|decidid[oa]|cerrad[oa]|abiert[oa]|tranquil[oa]|atrapad[oa]|escuchad[oa]|protegid[oa]|agotad[oa]|segur[oa]|c[oó]mod[oa]|distanciad[oa]|agobiad[oa]|preparad[oa]|superad[oa]|gastad[oa]|desbordad[oa]|quiet[oa]|atorad[oa]|encerrad[oa]|enter[oa]|librad[oa]|atad[oa]|paralizad[oa]|paralisad[oa]|concentrad[oa]|obligad[oa]|respetad[oa]|anclad[oa]|aferrad[oa]|detenid[oa])s? (?:estás|estés|te sientes|te sentirías|te sentirás)' + END,
    // "tú sola", "cargar sola", "quedarte sola" ("solo" = only is excluded by the lookahead)
    L + '(?:t[úu]|cargar|cargues|cargas|aguantar|aguantado|pelear|peleando|sostener|sostenerlo|sostienes|resolverlo|quedarte|te quedas|te quedes) (?:con todo )?(?:todo )?(?:sol[oa])(?! (?:mirando|viendo|pensando|buscando|esperando|lo|la|los|las|si|cuando|que|necesitas|necesita|tienes|quieres|puedes|debes|vas|hay|con(?! todo\\b))\\b)' + END,
    // "eres la que / el que mejor sabe" -> neutral: "nadie sabe mejor que tú". Only right after eres/serás/fuiste/seas, so "la carta que" and "el que sigue" never match.
    L + '(?:eres|serás|fuiste|seas) (?:la|el) que' + END,
    // "ser perfecta", "estar perfecto" about the reader (not "el momento perfecto")
    L + '(?:ser|estar|eres|seas|estés|sido|estado) (?:(?:muy|tan|medio|un poco|m[aá]s|demasiado) )?(?:perfect[oa])s?' + END,
    // "hacerlo todo solo/sola", "cargar todo sola"
    L + '(?:hacer|hacerlo|hacerla|hagas|cargarlo|cargarla) (?:con todo )?(?:todo )?(?:sol[oa])(?! (?:mirando|viendo|pensando|buscando|esperando|lo|la|los|las|si|cuando|que|necesitas|necesita|tienes|quieres|puedes|debes|vas|hay|con(?! todo\\b))\\b)' + END,
    // "salir bien librada/o"
    L + '(?:salir|sales|salgas|saldrás|saliste) (?:bien )?librad[oa]s?' + END,
    // Gendered Mexican pet names. Neutral and unspecified readers must never hear these.
    L + 'mij[oa]s?' + END,
  ].join('|'));
const GENDERED_ABOUT_USER = new RegExp(GENDERED_SRC, 'iu');
const GENDERED_ALL = new RegExp(GENDERED_SRC, 'giu');


// ---------- AI spend logging ----------
// One public.events row (name 'ai_call') per call to Anthropic, including failed attempts (429/529) and the
// neutral-reader rewrite. Fire-and-forget: never awaited on the reading's path, and any logging error is swallowed.
type AiLog = { userId: string; market: string; kind: string; addressPref?: string | null };
type AnthropicUsage = {
  input_tokens?: number; output_tokens?: number;
  cache_creation_input_tokens?: number; cache_read_input_tokens?: number;
  cache_creation?: { ephemeral_5m_input_tokens?: number; ephemeral_1h_input_tokens?: number };
};
function logAiCall(log: AiLog, rewrite: boolean, ok: boolean, usage?: AnthropicUsage, status?: number, model?: string, attempt?: number) {
  try {
    const u = usage ?? {};
    const props: Record<string, unknown> = {
      model: model ?? MODEL,
      kind: rewrite ? 'rewrite' : log.kind,
      input_tokens: u.input_tokens ?? 0,
      output_tokens: u.output_tokens ?? 0,
      rewrite,
      ok,
    };
    if (rewrite) props.for_kind = log.kind;
    if (rewrite && attempt !== undefined) props.attempt = attempt;
    if (u.cache_creation_input_tokens) props.cache_write_tokens = u.cache_creation_input_tokens;
    if (u.cache_read_input_tokens) props.cache_read_tokens = u.cache_read_input_tokens;
    if (u.cache_creation?.ephemeral_1h_input_tokens) props.cache_write_1h_tokens = u.cache_creation.ephemeral_1h_input_tokens;
    if (status !== undefined) props.status = status;
    const p = Promise.resolve(
      supabase.from('events').insert({ user_id: log.userId, name: 'ai_call', market: log.market, props }),
    ).then(({ error }) => { if (error) console.error('reading: ai_call log failed', error.message); })
      .catch((e) => console.error('reading: ai_call log failed', e));
    // Keep the isolate alive until the insert finishes, without holding up the response.
    (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime?.waitUntil?.(p);
  } catch (e) {
    console.error('reading: ai_call log failed', e);
  }
}

/** Portuguese markers that should not appear in a Mexican Spanish reading, and vice versa. */
const PT_MARKERS = /(?:(?<![\p{L}])voc[êe](?![\p{L}])|(?<![\p{L}])n[ãa]o(?![\p{L}])|ção(?![\p{L}]))/iu;
const ES_MARKERS = /(?:(?<![\p{L}])usted(?:es)?(?![\p{L}])|(?<![\p{L}])tú(?![\p{L}])|ción(?![\p{L}]))/iu;
const countGendered = (t: string) => (t.match(GENDERED_ALL) ?? []).length;

/** The model correcting itself mid-text, e.g. "dê a você mesma... não, dê a você". Counted as a defect like a gendered word.
 * Only an ellipsis or dash followed by "não/no," counts, so a plain "não"/"no" in a normal sentence never matches;
 * "quer dizer", "digo" and "ou melhor" only count when set off by a comma, ellipsis or dash before them. */
const SELF_CORRECTION_ALL = new RegExp([
  String.raw`(?:\.{2,}|…|—|–|\s-)\s*(?:não|nao|no)\s*,`,
  String.raw`(?:,\s*|…\s*|\.{2,}\s*|—\s*)(?:quer dizer|ou melhor|digo)\s*[,:]`,
  String.raw`(?<!lo )(?<![\p{L}])mejor dicho(?![\p{L}])`,
  String.raw`(?:\.{2,}|…|—|,)\s*(?:perdón|perdão)\s*,`,
].join('|'), 'giu');
const defectsIn = (t: string) => [...(t.match(GENDERED_ALL) ?? []), ...(t.match(SELF_CORRECTION_ALL) ?? [])].map((w) => w.trim());
const wrongLanguageFor = (locale: string, t: string) => locale === 'es-MX' ? PT_MARKERS.test(t) : locale === 'pt-BR' ? ES_MARKERS.test(t) : false;

type ClaudeCall = {
  text: string;
  stopReason?: string;
};

async function readAnthropicStream(
  res: Response,
  onDelta?: (full: string) => void,
): Promise<{ text: string; usage?: AnthropicUsage; stopReason?: string; model?: string }> {
  const reader = res.body?.getReader();
  if (!reader) throw new Error('anthropic stream missing body');
  const decoder = new TextDecoder();
  let buf = '';
  let text = '';
  let usage: AnthropicUsage | undefined;
  let stopReason: string | undefined;
  let model: string | undefined;
  const take = (chunk: string) => {
    buf += chunk;
    const parts = buf.split('\n\n');
    buf = parts.pop() ?? '';
    for (const part of parts) {
      const dataLine = part.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
      if (!dataLine || dataLine === '[DONE]') continue;
      let ev: {
        type?: string;
        message?: { usage?: AnthropicUsage; model?: string };
        delta?: { type?: string; text?: string; stop_reason?: string };
        usage?: AnthropicUsage;
      };
      try { ev = JSON.parse(dataLine); } catch { continue; }
      if (ev.type === 'message_start') {
        usage = { ...usage, ...ev.message?.usage };
        model = ev.message?.model ?? model;
      } else if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta' && ev.delta.text) {
        text += ev.delta.text;
        onDelta?.(text);
      } else if (ev.type === 'message_delta') {
        if (ev.delta?.stop_reason) stopReason = ev.delta.stop_reason;
        if (ev.usage) usage = { ...usage, ...ev.usage };
      }
    }
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    take(decoder.decode(value, { stream: true }));
  }
  take(decoder.decode());
  return { text: text.trim(), usage, stopReason, model };
}

async function askClaude(
  m: ServerMarket,
  who: string,
  deckLabel: string,
  positions: string[],
  cards: Drawn[],
  task: string,
  maxTokens: number,
  log: AiLog,
  stream?: LiveDeltaSink,
  model = MODEL,
) {
  const names = CARD_NAMES[m.locale] ?? {};
  // The local name is what the app prints under each card; the English name is only for meaning.
  const layout = cards
    .map((c, i) => `${i + 1}. ${positions[i]}: "${names[c.key] ?? c.en}" (${c.en})${c.reversed ? ' (reversed)' : ''}`)
    .join('\n');
  const system = systemBlocks(m, RULES, who);
  // For someone with no stated gender, repeat the rule right before the task, where it is least likely to be skipped.
  const genderCheck = genderUnknown(who)
    ? '\n\n' + (m.genderCheck ?? DEFAULT_GENDER_CHECK)
    : '';
  // pt-BR only: decide from this user's recent readings whether a pet name is allowed.
  let petPlan: PetNamePlan | null = null;
  if (m.locale === 'pt-BR') {
    try {
      const { data: recent, error: recentErr } = await supabase.from('readings').select('text')
        .eq('user_id', log.userId).order('created_at', { ascending: false }).limit(12);
      if (recentErr) throw recentErr;
      petPlan = planPetName((recent ?? []).map((row) => row.text ?? ''), log.addressPref);
    } catch (e) {
      console.error('reading: pet-name history lookup failed, using no pet name', e);
      petPlan = { allowed: null };
    }
  }
  const petLine = petPlan ? '\n\n' + petNameInstruction(petPlan) : '';
  const user = `${who ? `${who}\n\n` : ''}Deck: ${deckLabel}\nCards drawn:\n${layout}\n\n${task}${genderCheck}${petLine}`;
  const finishPetNames = (raw: string) => {
    if (!petPlan) return raw;
    const cleaned = enforcePetNames(raw, petPlan);
    if (cleaned !== raw) stream?.onReplace?.(cleaned);
    return cleaned;
  };
  const callClaude = async (
    messages: { role: 'user' | 'assistant'; content: string }[],
    rewrite = false,
    rewriteAttempt?: number,
    live?: { onDelta?: (full: string) => void },
  ): Promise<ClaudeCall> => {
  const payload = JSON.stringify({
    model,
    max_tokens: maxTokens,
    thinking: { type: 'disabled' },
    system,
    messages,
    ...(live ? { stream: true } : {}),
  });
  let res!: Response;
  for (let attempt = 0; attempt <= RETRY_WAITS_MS.length; attempt++) {
    try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': anthropicKey(),
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      // Thinking off: readings are short creative text, and thinking would eat the token budget.
      body: payload,
      signal: AbortSignal.timeout(45_000),
    });
    } catch (e) {
      logAiCall(log, rewrite, false, undefined, 0, undefined, rewriteAttempt);
      if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
        throw new BusyError(0);
      }
      throw e;
    }
    if (!BUSY_STATUSES.has(res.status)) break;
    // Busy attempt: one ai_call row with ok false (retries count as calls).
    logAiCall(log, rewrite, false, undefined, res.status, undefined, rewriteAttempt);
    console.error('reading: anthropic busy', res.status, 'attempt', attempt + 1);
    if (attempt === RETRY_WAITS_MS.length) break;
    // Honour a short Retry-After, otherwise back off 0.8 s then 2 s (with a little jitter).
    const asked = Number(res.headers.get('retry-after'));
    await res.body?.cancel();
    await sleep(Number.isFinite(asked) && asked > 0 ? Math.min(asked * 1000, 3000) : RETRY_WAITS_MS[attempt] + Math.floor(Math.random() * 250));
  }
  if (BUSY_STATUSES.has(res.status)) {
    await res.body?.cancel();
    throw new BusyError(res.status);
  }
  if (!res.ok) {
    const errText = await res.text();
    logAiCall(log, rewrite, false, undefined, res.status, undefined, rewriteAttempt);
    throw new Error(`anthropic ${res.status}: ${errText}`);
  }
  if (live) {
    let streamed;
    try {
      streamed = await readAnthropicStream(res, live.onDelta);
    } catch (e) {
      logAiCall(log, rewrite, false, undefined, res.status, undefined, rewriteAttempt);
      throw e;
    }
    if (streamed.stopReason === 'refusal') {
      logAiCall(log, rewrite, true, streamed.usage, res.status, streamed.model, rewriteAttempt);
      return { text: m.refusal, stopReason: 'refusal' };
    }
    if (!streamed.text) {
      logAiCall(log, rewrite, false, streamed.usage, res.status, streamed.model, rewriteAttempt);
      throw new Error(`anthropic empty response (stop_reason: ${streamed.stopReason})`);
    }
    logAiCall(log, rewrite, true, streamed.usage, res.status, streamed.model, rewriteAttempt);
    return { text: streamed.text, stopReason: streamed.stopReason };
  }
  let data;
  try {
    data = await res.json();
  } catch (e) {
    logAiCall(log, rewrite, false, undefined, res.status, undefined, rewriteAttempt);
    throw e;
  }
  if (data.stop_reason === 'refusal') {
    logAiCall(log, rewrite, true, data.usage, res.status, data.model, rewriteAttempt);
    return { text: m.refusal, stopReason: 'refusal' };
  }
  const text = (data.content ?? []).map((b: { type: string; text?: string }) => (b.type === 'text' ? b.text : '')).join('').trim();
  // Never save (or charge a free question for) an empty reading.
  if (!text) {
    logAiCall(log, rewrite, false, data.usage, res.status, data.model, rewriteAttempt);
    throw new Error(`anthropic empty response (stop_reason: ${data.stop_reason})`);
  }
  logAiCall(log, rewrite, true, data.usage, res.status, data.model, rewriteAttempt);
  return { text, stopReason: data.stop_reason };
  };
  const first = await callClaude([{ role: 'user', content: user }], false, undefined, stream);
  if (first.stopReason === 'refusal') return first.text;
  const text = first.text;
  // Safety net for someone with no stated gender: at most one rewrite, never a second serial generation.
  if (genderCheck) {
    const draftDefects = defectsIn(text);
    if (draftDefects.length) {
      const words = (items: string[]) => [...new Set(items.map((w) => w.toLowerCase()))].join(', ');
      console.error('reading: defects for neutral reader, rewriting once:', words(draftDefects));
      const rewriteExamples = m.locale === 'es-MX'
        ? '(for example "sientes soledad" instead of "te sientes sola", "ya puedes dar el paso" instead of "estás lista", "vamos a mirar estas cartas" instead of "vamos juntos")'
        : '(use "você" constructions, for example "de você" instead of "de si mesma", "solidão" instead of "sozinha", "vamos olhar essas cartas" instead of "vamos olhar juntas")';
      const rewriteGrammarNote = m.locale === 'es-MX' ? '' : ' Never put a noun straight after "está" as if it were an adjective: "Você está cansaço de esperar" is wrong Portuguese; say "o cansaço de esperar já pesa" or "esperar tanto cansa".';
      const noSelfCorrect = ' Never correct yourself in the text: do not write a phrase and then take it back (no "... não,", "... no,", ", quer dizer,", ", digo,", "mejor dicho"). Write only the final wording.';
      const instruction =
        `Your draft used words or self-corrections that should not be there: ${words(draftDefects)}. Write the whole reading again, same cards, same meaning, same length and warmth, with no gendered adjective, participle or noun about the person ` + rewriteExamples + `.` + rewriteGrammarNote + noSelfCorrect + (petPlan ? ' ' + petNameInstruction(petPlan) : '') + ` Write it in ${m.language} (${m.locale}), the same language as the draft. Reply with the reading only.`;
      try {
        const fixed = await callClaude([
          { role: 'user', content: user },
          { role: 'assistant', content: text },
          { role: 'user', content: instruction },
        ], true, 1);
        if (fixed.stopReason === 'refusal') return finishPetNames(text);
        if (wrongLanguageFor(m.locale, fixed.text)) {
          console.error('reading: neutral rewrite looks like the wrong language for', m.locale, '- keeping draft');
          return finishPetNames(text);
        }
        const hits = defectsIn(fixed.text).length;
        if (hits < draftDefects.length) {
          console.error('reading: neutral rewrite kept rewrite 1 (defects: draft=' + draftDefects.length + ', rewrite 1=' + hits + ')');
          stream?.onReplace?.(fixed.text);
          return finishPetNames(fixed.text);
        }
        console.error('reading: neutral rewrite kept draft (defects: draft=' + draftDefects.length + ', rewrite 1=' + hits + ')');
      } catch (e) {
        console.error('reading: neutral rewrite failed, keeping draft', e);
      }
      return finishPetNames(text);
    }
  }
  return finishPetNames(text);
}

const SIGNS: [number, number, string][] = [
  [1, 20, 'Capricorn'], [2, 19, 'Aquarius'], [3, 20, 'Pisces'], [4, 20, 'Aries'], [5, 21, 'Taurus'], [6, 21, 'Gemini'],
  [7, 22, 'Cancer'], [8, 23, 'Leo'], [9, 23, 'Virgo'], [10, 23, 'Libra'], [11, 22, 'Scorpio'], [12, 22, 'Sagittarius'], [12, 31, 'Capricorn'],
];
const SIGN_ES: Record<string, string> = {
  Capricorn: 'Capricornio', Aquarius: 'Acuario', Pisces: 'Piscis', Aries: 'Aries', Taurus: 'Tauro',
  Gemini: 'Géminis', Cancer: 'Cáncer', Leo: 'Leo', Virgo: 'Virgo', Libra: 'Libra', Scorpio: 'Escorpio',
  Sagittarius: 'Sagitario',
};
function sunSign(iso: string | null, marketId = 'pt-BR'): string | null {
  if (!iso) return null;
  const [, m, d] = iso.split('-').map(Number);
  let name = 'Capricorn';
  for (const [mm, dd, sign] of SIGNS) if (m < mm || (m === mm && d <= dd)) { name = sign; break; }
  return marketId === 'es-MX' ? SIGN_ES[name] : name;
}

const FOCUS: Record<string, string> = { love: 'love life', work: 'work and money', family: 'family', self: 'themselves and their own path' };
const REL: Record<string, string> = { single: 'single', dating: 'seeing someone', committed: 'in a committed relationship', complicated: "in a complicated situation" };

type Profile = { first_name?: string | null; birth_date?: string | null; focus?: string | null; relationship?: string | null; invite?: string | null; address_pref?: string | null };

function personal(p: Profile, marketId = 'pt-BR'): string {
  const bits: string[] = [];
  if (p.address_pref === 'f') bits.push('Grammatical gender: the person asked to be spoken to in the FEMININE. Use feminine adjectives, participles and pet names about them (querida, sozinha / querida, sola).');
  else if (p.address_pref === 'm') bits.push('Grammatical gender: the person asked to be spoken to in the MASCULINE. Use masculine adjectives, participles and pet names about them (querido, sozinho / querido, solo).');
  else bits.push('Grammatical gender: UNKNOWN. Never use a gendered adjective, participle or noun about the person, and never fall back on the masculine as a default. If their own question uses a gendered word about themselves (sozinha, cansada, sola), do not repeat it: name the feeling with a noun or a verb instead (solidão, cansaço, "sentir solidão", "esperar tanto pesa"). Rephrase with "você" / "tú" constructions. Never say "mija" or "mijo".');
  if (p.first_name) bits.push(`Their name is ${p.first_name}; use it once, naturally.`);
  const sign = sunSign(p.birth_date ?? null, marketId);
  if (sign && marketId === 'es-MX') bits.push(`Sun sign: ${sign}. If you mention it, use exactly this Spanish name, at most once, and never in the opening sentence.`);
  else if (sign) bits.push(`Sun sign: ${sign}. Mention it only if it genuinely adds something, at most once, never in the opening sentence, and always translated into the reply language.`);
  if (p.focus && FOCUS[p.focus]) bits.push(`Right now they care most about their ${FOCUS[p.focus]}.`);
  if (p.relationship && REL[p.relationship]) bits.push(`They are ${REL[p.relationship]}.`);
  return bits.length ? `About the person:\n${bits.join('\n')}` : '';
}

const DECK_LABEL: Record<Deck, string> = { tarot: 'Rider-Waite-Smith Tarot', cigano: 'Baralho Cigano (Lenormand, 36 cards)' };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const jwt = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const { data: auth } = await supabase.auth.getUser(jwt);
  const user = auth?.user;
  if (!user) return json({ error: 'auth' }, 401);

  let body: { kind?: string; market?: string; country?: string; deck?: Deck; question?: string; specialId?: string; profile?: Profile; code?: string; with?: string; stream?: boolean; stream_chunks?: boolean };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const marketId = body.market && MARKETS[body.market] ? body.market : 'pt-BR';
  const country = marketId === 'es-MX' ? visitorCountry(req, body.country) : null;
  const base = MARKETS[marketId];
  const m = marketId === 'es-MX' && isUsVisitor(country)
    ? { ...base, crisis: US_CRISIS_INSTRUCTION, crisisReply: US_CRISIS_REPLY }
    : base;
  const today = todayIn(m.timeZone);
  const wantStream = body.stream === true;
  const wantChunks = wantStream && body.stream_chunks === true;

  const { data: existing } = await supabase.from('profiles').select('*').eq('user_id', user.id).maybeSingle();
  const profile = existing ?? { user_id: user.id, market: marketId, free_questions_used: 0, daily_date: null, daily_reading_id: null, created_at: new Date().toISOString() };
  if (!existing) await supabase.from('profiles').insert(profile);
  // Stamp / resolve the Brazil price cohort on the server. The client cannot set it.
  const priceCohort = await resolvePriceCohort(supabase, user.id, marketId, req);
  profile.price_cohort = priceCohort;

  // ---------- Save onboarding answers ----------
  if (body.kind === 'profile') {
    const p = body.profile ?? {};
    const clean = {
      first_name: typeof p.first_name === 'string' ? p.first_name.trim().slice(0, 40) || null : null,
      birth_date: typeof p.birth_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.birth_date) ? p.birth_date : null,
      focus: p.focus && FOCUS[p.focus] ? p.focus : null,
      relationship: p.relationship && REL[p.relationship] ? p.relationship : null,
    };
    const { error } = await supabase.from('profiles').update(clean).eq('user_id', user.id);
    return json({ ok: !error }, error ? 500 : 200);
  }

  // ---------- How the person wants to be addressed (feminine, masculine or neutral) ----------
  if (body.kind === 'address') {
    const a = (body as { address?: string }).address;
    if (a !== 'f' && a !== 'm' && a !== 'n') return json({ ok: false }, 400);
    const { error } = await supabase.from('profiles').update({ address_pref: a }).eq('user_id', user.id);
    return json({ ok: !error }, error ? 500 : 200);
  }

  // ---------- Arrived through a friend's link (once, before the first reading) ----------
  if (body.kind === 'invited') {
    const code = typeof body.code === 'string' ? body.code.trim().toLowerCase() : '';
    if (!/^[a-z0-9]{5,12}$/.test(code) || profile.invited_by) return json({ ok: false });
    const { count: done } = await supabase.from('readings').select('id', { count: 'exact', head: true }).eq('user_id', user.id);
    if ((done ?? 0) > 0) return json({ ok: false });
    const { data: inviter } = await supabase.from('profiles').select('user_id, first_name').eq('invite_code', code).maybeSingle();
    if (!inviter || inviter.user_id === user.id) return json({ ok: false });
    const { data: claimed } = await supabase.rpc('claim_invite_bonus', { p_user_id: user.id, p_inviter: inviter.user_id });
    if (!(claimed as { ok?: boolean } | null)?.ok) return json({ ok: false });
    return json({ ok: true, inviterName: inviter.first_name ?? null });
  }

  // ---------- Home-screen install: unlocks the 2nd free question once. ----------
  if (body.kind === 'pwa_install') {
    const { data: marked } = await supabase.rpc('mark_pwa_install', { p_user_id: user.id });
    const row = marked as { ok?: boolean; pwa_installed_at?: string } | null;
    if (row?.ok) profile.pwa_installed_at = row.pwa_installed_at ?? new Date().toISOString();
    else {
      await supabase.from('profiles').update({ pwa_installed_at: new Date().toISOString() }).eq('user_id', user.id).is('pwa_installed_at', null);
      profile.pwa_installed_at = profile.pwa_installed_at ?? new Date().toISOString();
    }
    const todayNow = todayInTz(m.timeZone);
    const limit = questionLimitFor(profile, todayNow, m.timeZone);
    return json({
      ok: true,
      freeLeft: freeLeftOf(profile.free_questions_used ?? 0, profile.bonus_questions ?? 0, limit),
      secondQuestion: secondQuestionState({
        createdAt: profile.created_at,
        pwaInstalledAt: profile.pwa_installed_at,
        today: todayNow,
        timeZone: m.timeZone,
        freeUsed: profile.free_questions_used ?? 0,
        baseLimit: FREE_QUESTIONS,
      }),
    });
  }

  // ---------- Shared streak partner. Does not grant the invite's bonus question. ----------
  if (body.kind === 'pair') {
    try {
      const viaInviter = body.with === 'inviter';
      const code = viaInviter ? null : (typeof body.code === 'string' ? body.code.trim().toLowerCase() : '');
      return json(await pairUsers(user.id, profile, code));
    } catch (e) {
      console.error('pair', e);
      return json({ ok: false, reason: 'unknown' });
    }
  }

  const who = personal(profile, marketId);
  const yesterday = shiftDate(today, -1);
  const dayBefore = shiftDate(today, -2);
  const live = livePersonalStreak({
    dailyDate: profile.daily_date,
    streak: profile.streak ?? 0,
    today,
    lastSave: profile.streak_save_on ?? null,
  });
  const liveStreak = live.streak;
  const questionLimit = questionLimitFor(profile, today, m.timeZone);
  const freeLeftNow = (used: number, bonus: number) => freeLeftOf(used, bonus, questionLimit);

  // ---------- Ritual status (home screen) ----------
  if (body.kind === 'status') {
    const seenAt = new Date().toISOString();
    const prevSeen = profile.last_seen_at ?? profile.created_at ?? seenAt;
    await supabase.from('profiles').update({ last_seen_at: seenAt }).eq('user_id', user.id);
    const inviteCode = await ensureInviteCode(user.id, profile.invite_code);
    const { count: invited } = await supabase.from('profiles').select('user_id', { count: 'exact', head: true })
      .eq('invited_by', user.id).not('invite_rewarded_at', 'is', null);
    let shared = null;
    let pairSuggested: { name: string | null } | null = null;
    try {
      shared = await sharedFor(user.id, profile.streak_partner, today, yesterday, profile.daily_date === today, dayBefore);
      if (!profile.streak_partner && profile.invited_by) {
        const { data: inviter } = await supabase.from('profiles').select('first_name, streak_partner').eq('user_id', profile.invited_by).maybeSingle();
        if (inviter && !inviter.streak_partner) pairSuggested = { name: inviter.first_name ?? null };
      }
    } catch (e) {
      console.error('shared streak', e);
    }
    return json({
      inviteCode,
      invitesRewarded: invited ?? 0,
      streak: liveStreak,
      best: profile.best_streak ?? 0,
      doneToday: profile.daily_date === today,
      next: nextGift(liveStreak),
      saveAvailable: live.saveAvailable,
      savePending: live.savePending,
      freeLeft: freeLeftNow(profile.free_questions_used, profile.bonus_questions ?? 0),
      secondQuestion: secondQuestionState({
        createdAt: profile.created_at,
        pwaInstalledAt: profile.pwa_installed_at,
        today,
        timeZone: m.timeZone,
        freeUsed: profile.free_questions_used ?? 0,
        baseLimit: FREE_QUESTIONS,
      }),
      yearCardDrawn: !!profile.year_card_reading_id,
      lastSeenAt: prevSeen,
      giftSpecials: profile.gift_specials ?? 0,
      address: profile.address_pref ?? null,
      shared,
      pairSuggested,
    });
  }

  // ---------- Self-harm signal: a fixed caring reply with the support line. No cards, no AI, nothing charged,
  // and it comes before every limit so it also reaches someone with no free questions left.
  if ((body.kind === 'ask' || body.kind === 'special') && CRISIS_RE.test(body.question ?? '')) {
    await supabase.from('events').insert({ user_id: user.id, name: 'crisis_reply', props: { kind: body.kind }, market: marketId });
    return json({
      id: `crisis-${Date.now()}`, cards: [], positions: [], text: m.crisisReply, crisis: true,
      freeLeft: freeLeftNow(profile.free_questions_used ?? 0, profile.bonus_questions ?? 0),
    });
  }

  let ipCounted = false;
  let askCredit: { usedBonus: boolean } | null = null;
  let giftHeld = false;
  let dailyClaimed = false;
  const refundHeld = async () => {
    if (askCredit) {
      await supabase.rpc('refund_ask_credit', { p_user_id: user.id, p_used_bonus: askCredit.usedBonus });
      askCredit = null;
    }
    if (giftHeld) {
      await supabase.rpc('refund_gift_special', { p_user_id: user.id });
      giftHeld = false;
    }
    if (dailyClaimed) {
      await supabase.rpc('release_daily_claim', { p_user_id: user.id, p_today: today });
      dailyClaimed = false;
    }
    if (ipCounted) {
      await refundReadingIpRate(req, supabase);
      ipCounted = false;
    }
  };

  try {
    // ---------- Daily card: free, one per day, cached ----------
    if (body.kind === 'daily') {
      if (profile.daily_date === today && profile.daily_reading_id) {
        const { data: r } = await supabase.from('readings').select('*').eq('id', profile.daily_reading_id).single();
        if (r) {
          try { await sharedFor(user.id, profile.streak_partner, today, yesterday, true, dayBefore); } catch { /* the card still opens */ }
          return json({ id: r.id, cards: r.cards, positions: [m.dailyPosition], text: r.text, streak: liveStreak, gift: null, next: nextGift(liveStreak), saved: false, saveAvailable: live.saveAvailable });
        }
      }
      const { data: claim } = await supabase.rpc('claim_daily_draw', { p_user_id: user.id, p_today: today });
      const claimRow = claim as { status?: string; reading_id?: string; streak?: number; prev_daily_date?: string | null } | null;
      if (claimRow?.status === 'cached' && claimRow.reading_id) {
        const { data: r } = await supabase.from('readings').select('*').eq('id', claimRow.reading_id).single();
        if (r) {
          try { await sharedFor(user.id, profile.streak_partner, today, yesterday, true, dayBefore); } catch { /* the card still opens */ }
          return json({ id: r.id, cards: r.cards, positions: [m.dailyPosition], text: r.text, streak: claimRow.streak ?? liveStreak, gift: null, next: nextGift(claimRow.streak ?? liveStreak), saved: false, saveAvailable: live.saveAvailable });
        }
      }
      if (claimRow?.status === 'busy') {
        for (let i = 0; i < 8; i++) {
          await sleep(400);
          const { data: again } = await supabase.from('profiles').select('daily_date, daily_reading_id, streak').eq('user_id', user.id).maybeSingle();
          if (again?.daily_date === today && again.daily_reading_id) {
            const { data: r } = await supabase.from('readings').select('*').eq('id', again.daily_reading_id).single();
            if (r) return json({ id: r.id, cards: r.cards, positions: [m.dailyPosition], text: r.text, streak: again.streak ?? liveStreak, gift: null, next: nextGift(again.streak ?? liveStreak), saved: false, saveAvailable: live.saveAvailable });
          }
        }
        return json({ error: 'busy', message: m.busy }, 503);
      }
      if (claimRow?.status !== 'claimed') return json({ error: 'generic' }, 500);
      dailyClaimed = true;
      const rate = await enforceDailyIpRate(req, user.id, m);
      if (rate.limited) {
        await refundHeld();
        return rate.limited;
      }
      ipCounted = rate.counted;
      const cards = draw('tarot', 1);
      const finishDaily = async (live?: LiveDeltaSink) => {
        const text = await askClaude(m, who, DECK_LABEL.tarot, [m.dailyPosition], cards,
          dailyTask(), 480,
          { userId: user.id, market: marketId, kind: 'daily', addressPref: profile.address_pref }, live);
        const { data: r, error: insErr } = await supabase.from('readings')
          .insert({ user_id: user.id, market: marketId, kind: 'daily', deck: 'tarot', cards, text }).select('id').single();
        if (insErr || !r?.id) {
          console.error('reading insert failed', insErr);
          await refundHeld();
          throw new Error('insert');
        }
        const prevDate = claimRow.prev_daily_date ?? profile.daily_date;
        const drawn = applyPersonalDraw({
          prevDate,
          prevStreak: claimRow.streak ?? profile.streak ?? 0,
          today,
          lastSave: profile.streak_save_on ?? null,
        });
        const { data: done } = await supabase.rpc('complete_daily_draw', {
          p_user_id: user.id, p_today: today, p_yesterday: yesterday, p_day_before: dayBefore, p_reading_id: r.id,
        });
        const fin = (done && typeof done === 'object' ? done : null) as {
          kept?: string; streak?: number; gift?: Gift | null; saved?: boolean; save_available?: boolean;
        } | null;
        let streak = fin?.streak ?? drawn.streak;
        let gift = (fin?.gift ?? giftFor(streak)) as Gift | null;
        let saved = fin?.saved ?? drawn.usedSave;
        let saveAvail = fin?.save_available ?? saveAvailable(drawn.saveOn, today);
        if (!fin?.kept) {
          const { data: legacy } = await supabase.rpc('finalize_daily_draw', {
            p_user_id: user.id, p_today: today, p_reading_id: r.id, p_streak: drawn.streak, p_gift: giftFor(drawn.streak),
          });
          streak = (legacy as { streak?: number } | null)?.streak ?? drawn.streak;
          gift = giftFor(streak);
          saved = drawn.usedSave;
          saveAvail = saveAvailable(drawn.saveOn, today);
          if (drawn.usedSave) {
            await supabase.from('profiles').update({ streak_save_on: today }).eq('user_id', user.id);
          }
        }
        dailyClaimed = false;
        ipCounted = false;
        const keptId = fin?.kept ?? r.id;
        if (keptId !== r.id) {
          const { data: kept } = await supabase.from('readings').select('*').eq('id', keptId).single();
          if (kept) {
            try { await sharedFor(user.id, profile.streak_partner, today, yesterday, true, dayBefore); } catch { /* the card still opens */ }
            return { id: kept.id, cards: kept.cards, positions: [m.dailyPosition], text: kept.text, streak, gift: null, next: nextGift(streak), saved: false, saveAvailable: saveAvail };
          }
        }
        try { await sharedFor(user.id, profile.streak_partner, today, yesterday, true, dayBefore); } catch { /* the card still opens */ }
        return { id: r.id, cards, positions: [m.dailyPosition], text, streak, gift, next: nextGift(streak), saved, saveAvailable: saveAvail };
      };
      if (wantStream) {
        return sseResponse(async (send) => {
          send('meta', { cards, positions: [m.dailyPosition], kind: 'daily' });
          try {
            send('done', await finishDaily(makeLiveDeltaSink(send, wantChunks)));
          } catch (e) {
            await refundHeld();
            send('error', { error: e instanceof BusyError ? 'busy' : 'generic', message: e instanceof BusyError ? m.busy : undefined });
          }
        });
      }
      try {
        return json(await finishDaily());
      } catch (e) {
        if (e instanceof BusyError) throw e;
        return json({ error: 'generic' }, 500);
      }
    }

    // Cached 2027 reading: return it even if Premium has hit today's cap.
    if (body.kind === 'year') {
      const { data: cached } = await supabase.from('readings').select('id, cards, text')
        .eq('user_id', user.id).eq('kind', 'special').eq('special_id', 'previsao2027')
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (cached) return json({ id: cached.id, cards: cached.cards, positions: m.yearPositions, text: cached.text });
    }

    if (body.kind === 'yearcard') {
      const { data: cached } = await supabase.from('readings').select('id, cards, text')
        .eq('user_id', user.id).eq('kind', 'special').eq('special_id', 'carta2027')
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (cached) return json({ id: cached.id, cards: cached.cards, positions: [m.yearCardPosition], text: cached.text });
    }

    const ent = await entitlements(user.id);

    if (ent.premium) {
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const { count } = await supabase.from('readings').select('id', { count: 'exact', head: true })
        .eq('user_id', user.id).neq('kind', 'daily').gte('created_at', since);
      if ((count ?? 0) >= PREMIUM_DAILY_CAP) return json({ error: 'fair_use' }, 429);
    }

    // ---------- New Year 2027: one free 3-card reading, then the same cards on return ----------
    // Does not spend the free question, a gift special, or a purchase. Pix and special checkout stay untouched.
    if (body.kind === 'year') {
      const specialId = 'previsao2027';
      const positions = m.yearPositions;
      const rate = await enforceFreeIpRate(req, user.id, profile, m, ent);
      if (rate.limited) return rate.limited;
      ipCounted = rate.counted;
      const cards = draw('tarot', 3);
      const finishYear = async (live?: LiveDeltaSink) => {
        const text = await askClaude(m, who, DECK_LABEL.tarot, positions, cards,
          yearForecastTask(),
          1000,
          { userId: user.id, market: marketId, kind: 'year', addressPref: profile.address_pref }, live, QUALITY_MODEL);
        const { data: r, error: insErr } = await supabase.from('readings')
          .insert({ user_id: user.id, market: marketId, kind: 'special', special_id: specialId, paid: false, deck: 'tarot', cards, text })
          .select('id').single();
        if (insErr || !r?.id) {
          const { data: existingYear } = await supabase.from('readings').select('id, cards, text')
            .eq('user_id', user.id).eq('kind', 'special').eq('special_id', specialId)
            .order('created_at', { ascending: true }).limit(1).maybeSingle();
          if (existingYear) {
            ipCounted = false;
            return { id: existingYear.id, cards: existingYear.cards, positions, text: existingYear.text };
          }
          console.error('reading insert failed', insErr);
          await refundHeld();
          throw new Error('insert');
        }
        ipCounted = false;
        return { id: r.id, cards, positions, text };
      };
      if (wantStream) {
        return sseResponse(async (send) => {
          send('meta', { cards, positions, kind: 'year' });
          try {
            send('done', await finishYear(makeLiveDeltaSink(send, wantChunks)));
          } catch (e) {
            await refundHeld();
            send('error', { error: e instanceof BusyError ? 'busy' : 'generic', message: e instanceof BusyError ? m.busy : undefined });
          }
        });
      }
      try {
        return json(await finishYear());
      } catch (e) {
        if (e instanceof BusyError) throw e;
        return json({ error: 'generic' }, 500);
      }
    }

    // ---------- One free Card of 2027: persist, never farm a second draw ----------
    if (body.kind === 'yearcard') {
      const specialId = 'carta2027';
      const positions = [m.yearCardPosition];
      const rate = await enforceFreeIpRate(req, user.id, profile, m, ent);
      if (rate.limited) return rate.limited;
      ipCounted = rate.counted;
      const cards = draw('tarot', 1);
      const finishYearCard = async (live?: LiveDeltaSink) => {
        const text = await askClaude(m, who, DECK_LABEL.tarot, positions, cards,
          yearCardTask(),
          850,
          { userId: user.id, market: marketId, kind: 'yearcard', addressPref: profile.address_pref }, live, QUALITY_MODEL);
        const { data: r, error: insErr } = await supabase.from('readings')
          .insert({ user_id: user.id, market: marketId, kind: 'special', special_id: specialId, paid: false, deck: 'tarot', cards, text })
          .select('id').single();
        if (insErr || !r?.id) {
          const { data: existingCard } = await supabase.from('readings').select('id, cards, text')
            .eq('user_id', user.id).eq('kind', 'special').eq('special_id', specialId)
            .order('created_at', { ascending: true }).limit(1).maybeSingle();
          if (existingCard) {
            ipCounted = false;
            await supabase.from('profiles').update({ year_card_reading_id: existingCard.id }).eq('user_id', user.id);
            return { id: existingCard.id, cards: existingCard.cards, positions, text: existingCard.text };
          }
          console.error('reading insert failed', insErr);
          await refundHeld();
          throw new Error('insert');
        }
        ipCounted = false;
        await supabase.from('profiles').update({ year_card_reading_id: r.id }).eq('user_id', user.id);
        return { id: r.id, cards, positions, text };
      };
      if (wantStream) {
        return sseResponse(async (send) => {
          send('meta', { cards, positions, kind: 'yearcard' });
          try {
            send('done', await finishYearCard(makeLiveDeltaSink(send, wantChunks)));
          } catch (e) {
            await refundHeld();
            send('error', { error: e instanceof BusyError ? 'busy' : 'generic', message: e instanceof BusyError ? m.busy : undefined });
          }
        });
      }
      try {
        return json(await finishYearCard());
      } catch (e) {
        if (e instanceof BusyError) throw e;
        return json({ error: 'generic' }, 500);
      }
    }

    // ---------- Ask a question: 3-card spread ----------
    if (body.kind === 'ask') {
      const deck: Deck = body.deck === 'cigano' ? 'cigano' : 'tarot';
      const question = (body.question ?? '').trim().slice(0, 300);
      if (question.length < 8) return json({ error: 'too_short' }, 400);
      if (!ent.premium) {
        const { data: spent, error: spendErr } = await supabase.rpc('consume_ask_credit', {
          p_user_id: user.id, p_free_limit: questionLimit,
        });
        const row = spent as { ok?: boolean; used_bonus?: boolean; free_questions_used?: number; bonus_questions?: number } | null;
        if (spendErr || !row?.ok) return json({ error: 'limit' }, 402);
        askCredit = { usedBonus: !!row.used_bonus };
        profile.free_questions_used = row.free_questions_used ?? profile.free_questions_used;
        profile.bonus_questions = row.bonus_questions ?? profile.bonus_questions;
      }

      const rate = await enforceFreeIpRate(req, user.id, profile, m, ent);
      if (rate.limited) {
        await refundHeld();
        return rate.limited;
      }
      ipCounted = rate.counted;

      const positions = m.positions[deck];
      const cards = draw(deck, 3);
      const firstFree = !ent.premium && (profile.free_questions_used ?? 0) <= 1 && !(askCredit?.usedBonus);
      const words = ent.premium ? '240-320' : firstFree ? '200-270' : '170-230';
      const finishAsk = async (live?: LiveDeltaSink) => {
        const text = await askClaude(m, who, DECK_LABEL[deck], positions, cards,
          askTask(question, words, firstFree),
          ent.premium ? 1100 : firstFree ? 1000 : 800,
          { userId: user.id, market: marketId, kind: 'ask', addressPref: profile.address_pref }, live, firstFree || ent.premium ? QUALITY_MODEL : MODEL);
        const { data: r, error: insErr } = await supabase.from('readings')
          .insert({ user_id: user.id, market: marketId, kind: 'ask', deck, question, cards, text }).select('id').single();
        if (insErr || !r?.id) {
          console.error('reading insert failed', insErr);
          await refundHeld();
          throw new Error('insert');
        }
        askCredit = null;
        ipCounted = false;
        await rewardInviter(profile);
        return {
          id: r.id, cards, positions, text,
          freeLeft: ent.premium ? null : freeLeftNow(profile.free_questions_used, profile.bonus_questions ?? 0),
        };
      };
      if (wantStream) {
        return sseResponse(async (send) => {
          send('meta', { cards, positions, kind: 'ask' });
          try {
            send('done', await finishAsk(makeLiveDeltaSink(send, wantChunks)));
          } catch (e) {
            await refundHeld();
            send('error', { error: e instanceof BusyError ? 'busy' : 'generic', message: e instanceof BusyError ? m.busy : undefined });
          }
        });
      }
      try {
        return json(await finishAsk());
      } catch (e) {
        if (e instanceof BusyError) throw e;
        return json({ error: 'generic' }, 500);
      }
    }

    // ---------- Special readings: premium, or one purchase = one reading ----------
    if (body.kind === 'special') {
      const sp = body.specialId ? m.specials[body.specialId] : undefined;
      if (!sp) return json({ error: 'bad_request' }, 400);
      let gifted = false;
      if (!ent.premium) {
        const { count } = await supabase.from('readings').select('id', { count: 'exact', head: true })
          .eq('user_id', user.id).eq('kind', 'special').eq('special_id', body.specialId!).eq('paid', true);
        const owned = (ent.purchases[sp.productId] ?? 0) + (ent.webSpecials[body.specialId!] ?? 0);
        if ((count ?? 0) >= owned) {
          // A streak gift covers one special reading of the person's choice.
          const { data: giftRow } = await supabase.rpc('consume_gift_special', { p_user_id: user.id });
          if (!(giftRow as { ok?: boolean } | null)?.ok) return json({ error: 'not_purchased' }, 402);
          // Held now so two taps cannot spend the same gift; refunded below if the AI call fails.
          gifted = true;
          giftHeld = true;
        }
      }
      const rate = await enforceFreeIpRate(req, user.id, profile, m, ent);
      if (rate.limited) {
        await refundHeld();
        return rate.limited;
      }
      ipCounted = rate.counted;
      const question = (body.question ?? '').trim().slice(0, 300);
      const cards = draw(sp.deck, sp.positions.length);
      const month = new Intl.DateTimeFormat('en', { timeZone: m.timeZone, month: 'long', year: 'numeric' }).format(new Date());
      const finishSpecial = async (live?: LiveDeltaSink) => {
        const text = await askClaude(m, who, DECK_LABEL[sp.deck], sp.positions, cards,
          specialTask(sp.focus, month, question, sp.positions.length > 6),
          2000,
          { userId: user.id, market: marketId, kind: 'special', addressPref: profile.address_pref }, live, QUALITY_MODEL);
        const { data: r, error: insErr } = await supabase.from('readings')
          .insert({ user_id: user.id, market: marketId, kind: 'special', special_id: body.specialId, paid: !ent.premium && !gifted, deck: sp.deck, question: question || null, cards, text })
          .select('id').single();
        if (insErr || !r?.id) {
          console.error('reading insert failed', insErr);
          await refundHeld();
          throw new Error('insert');
        }
        giftHeld = false;
        ipCounted = false;
        return { id: r.id, cards, positions: sp.positions, text };
      };
      if (wantStream) {
        return sseResponse(async (send) => {
          send('meta', { cards, positions: sp.positions, kind: 'special' });
          try {
            send('done', await finishSpecial(makeLiveDeltaSink(send, wantChunks)));
          } catch (e) {
            await refundHeld();
            send('error', { error: e instanceof BusyError ? 'busy' : 'generic', message: e instanceof BusyError ? m.busy : undefined });
          }
        });
      }
      try {
        return json(await finishSpecial());
      } catch (e) {
        if (e instanceof BusyError) throw e;
        return json({ error: 'generic' }, 500);
      }
    }

    return json({ error: 'bad_request' }, 400);
  } catch (e) {
    console.error(e);
    await refundHeld();
    if (e instanceof BusyError) return json({ error: 'busy', message: m.busy }, 503);
    return json({ error: 'generic' }, 500);
  }
});
