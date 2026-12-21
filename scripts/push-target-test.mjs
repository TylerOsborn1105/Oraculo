// Evening reminder targeting and shared-streak partner push. Run:
// node --experimental-strip-types scripts/push-target-test.mjs
import { readFileSync } from 'node:fs';
import { eveningReminderTarget, pairWaitDedupeKey, shouldSendPairWait } from '../supabase/functions/_shared/pushTarget.ts';
import { askedToday } from '../src/lib/reminderAsk.ts';
import { shiftDate } from '../supabase/functions/_shared/streakSave.ts';

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const today = '2026-12-21';
const yesterday = shiftDate(today, -1);

const cold = eveningReminderTarget({ dailyDate: shiftDate(today, -5), streak: 0, lastSave: null }, today);
if (cold.send) fail('cold users must not get the 8pm reminder');

const drew = eveningReminderTarget({ dailyDate: yesterday, streak: 2, lastSave: null }, today);
if (!drew.send || drew.reason !== 'gift_tomorrow' || !drew.giftTomorrow) fail('a 2-day streak is one day from the day-3 gift');

const protect = eveningReminderTarget({ dailyDate: yesterday, streak: 4, lastSave: null }, today);
if (!protect.send || protect.giftTomorrow || protect.liveStreak !== 4) fail('an active streak is reminded to protect it');

const pending = eveningReminderTarget({ dailyDate: shiftDate(today, -2), streak: 4, lastSave: null }, today);
if (!pending.send || pending.liveStreak !== 4) fail('a pending 1-day save still gets the evening reminder');

const opened = eveningReminderTarget({ dailyDate: today, streak: 5, lastSave: null }, today);
if (opened.send) fail('someone who already drew today is not reminded at 8pm');

const day7 = eveningReminderTarget({ dailyDate: yesterday, streak: 6, lastSave: null }, today);
if (!day7.send || !day7.giftTomorrow) fail('day 6 is one day from the day-7 reading');

if (!shouldSendPairWait({ meToday: false, partnerToday: true, hour: 14, alreadySentToday: false, hasPush: true })) {
  fail('a waiting partner with push gets one nudge');
}
if (shouldSendPairWait({ meToday: false, partnerToday: true, hour: 14, alreadySentToday: true, hasPush: true })) {
  fail('pair wait is once per local day');
}
if (shouldSendPairWait({ meToday: true, partnerToday: true, hour: 14, alreadySentToday: false, hasPush: true })) {
  fail('no pair wait after both have drawn');
}
if (shouldSendPairWait({ meToday: false, partnerToday: true, hour: 8, alreadySentToday: false, hasPush: true })) {
  fail('pair wait stays inside the daytime window');
}
if (shouldSendPairWait({ meToday: false, partnerToday: true, hour: 22, alreadySentToday: false, hasPush: true })) {
  fail('pair wait does not go out after 21:00');
}
if (shouldSendPairWait({ meToday: false, partnerToday: true, hour: 14, alreadySentToday: false, hasPush: false })) {
  fail('pair wait respects opt-in');
}

const key = pairWaitDedupeKey('user-a', today);
if (key !== `user-a:pair_wait:${today}`) fail('pair dedupe key');
if (pairWaitDedupeKey('user-a', today) !== pairWaitDedupeKey('user-a', today)) fail('same pair day is the same key');
if (pairWaitDedupeKey('user-a', today) === pairWaitDedupeKey('user-a', yesterday)) fail('a new day can send again');

if (askedToday('2026-12-21', '2026-12-21') !== true) fail('same-day dismissal stays hidden');
if (askedToday('2026-12-20', '2026-12-21') !== false) fail('next day can ask again');
if (askedToday(null, today)) fail('never asked is not a dismissal');

const push = readFileSync('supabase/functions/push/index.ts', 'utf8');
if (!push.includes('eveningReminderTarget') || !push.includes('shouldSendPairWait')) fail('push run must use the targeting helpers');
if (!push.includes("kind: 'pair_wait'")) fail('pair wait must be logged for dedupe');
if (!push.includes("kind: 'evening'")) fail('evening reminder must stay');
const copy = readFileSync('supabase/functions/_shared/push.ts', 'utf8');
if (!copy.includes('giftSoon') || !copy.includes('pairWait')) fail('push copy needs gift and pair lines');
if (!copy.includes('A carta de hoje destrava o seu presente') || !copy.includes('La carta de hoy abre tu regalito')) fail('both markets need gift-soon copy');
if (copy.includes('mija') || copy.includes('mijo')) fail('es-MX push copy must stay gender-neutral');

console.log('push-target ok');
