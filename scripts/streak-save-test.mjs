// Personal and shared 1-day streak saves. Run:
// node --experimental-strip-types scripts/streak-save-test.mjs
import { readFileSync } from 'node:fs';
import { nextShared } from '../supabase/functions/_shared/sharedStreak.ts';
import { applyPersonalDraw, livePersonalStreak, saveAvailable, shiftDate } from '../supabase/functions/_shared/streakSave.ts';

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const today = '2026-12-21';
const yesterday = shiftDate(today, -1);
const dayBefore = shiftDate(today, -2);
if (yesterday !== '2026-12-20' || dayBefore !== '2026-12-19') fail('calendar shift');

const kept = applyPersonalDraw({ prevDate: yesterday, prevStreak: 4, today, lastSave: null });
if (kept.usedSave || kept.streak !== 5) fail('yesterday continues without a save');

const saved = applyPersonalDraw({ prevDate: dayBefore, prevStreak: 4, today, lastSave: null });
if (!saved.usedSave || saved.streak !== 5 || saved.saveOn !== today) fail('one missed day saves a 2+ streak');

const short = applyPersonalDraw({ prevDate: dayBefore, prevStreak: 1, today, lastSave: null });
if (short.usedSave || short.streak !== 1) fail('a 1-day streak does not get a save');

const reset = applyPersonalDraw({ prevDate: shiftDate(today, -3), prevStreak: 6, today, lastSave: null });
if (reset.usedSave || reset.streak !== 1) fail('two missed days reset the streak');

const recent = applyPersonalDraw({ prevDate: dayBefore, prevStreak: 5, today, lastSave: shiftDate(today, -6) });
if (recent.usedSave || recent.streak !== 1) fail('a save inside the rolling 7 days is not available');
if (saveAvailable(shiftDate(today, -6), today)) fail('day 6 of the window must still be closed');

const again = applyPersonalDraw({ prevDate: dayBefore, prevStreak: 5, today, lastSave: shiftDate(today, -7) });
if (!again.usedSave || again.streak !== 6) fail('a save is available again on day 7');

const live = livePersonalStreak({ dailyDate: dayBefore, streak: 4, today, lastSave: null });
if (live.streak !== 4 || !live.savePending || !live.saveAvailable) fail('a pending save keeps the streak visible');

const cold = livePersonalStreak({ dailyDate: shiftDate(today, -4), streak: 4, today, lastSave: null });
if (cold.streak !== 0 || cold.savePending) fail('a longer gap is not pending');

const base = { storedStreak: 4, lastDate: dayBefore, today, yesterday, dayBefore, meToday: true, partnerToday: true, lastSave: null };
const sharedSave = nextShared(base);
if (!sharedSave.write || !sharedSave.saved || sharedSave.streak !== 5 || sharedSave.broken) fail('shared grace keeps the pair');

const sharedHold = nextShared({ ...base, meToday: true, partnerToday: false });
if (sharedHold.write || sharedHold.broken || sharedHold.streak !== 4 || !sharedHold.savePending || !sharedHold.waiting) {
  fail('shared grace stays pending until both draw');
}

const sharedSpent = nextShared({ ...base, lastSave: shiftDate(today, -3) });
if (sharedSpent.saved || sharedSpent.streak !== 1 || !sharedSpent.write) fail('shared save is limited to one per 7 days');

const sharedReset = nextShared({ ...base, lastDate: shiftDate(today, -3) });
if (sharedReset.saved || sharedReset.streak !== 1 || sharedReset.broken) fail('two missed shared days start again at 1');

const sql = readFileSync('supabase/migrations/20261221100000_streak_save_and_pair_push.sql', 'utf8');
if (!sql.includes('complete_daily_draw') || !sql.includes('reconcile_shared_streak')) fail('streak RPCs missing');
if (!sql.includes('for update') || !sql.includes('streak_save_on') || !sql.includes('shared_save_on')) fail('row locks and save dates missing');
if (!sql.includes('>= 7')) fail('rolling 7-day window missing from SQL');

const reading = readFileSync('supabase/functions/reading/index.ts', 'utf8');
if (!reading.includes('complete_daily_draw') || !reading.includes('reconcile_shared_streak')) fail('reading must use the locked streak RPCs');

console.log('streak-save ok');
