import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'streak_v1';
type Streak = { last: string; count: number };

function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export async function getStreak(): Promise<number> {
  const raw = await AsyncStorage.getItem(KEY).catch(() => null);
  if (!raw) return 0;
  const s: Streak = JSON.parse(raw);
  const yesterday = new Date(Date.now() - 86400000);
  return s.last === dayKey() || s.last === dayKey(yesterday) ? s.count : 0;
}

/** Call when the user opens today's card. Returns the new streak. */
export async function touchStreak(): Promise<number> {
  const raw = await AsyncStorage.getItem(KEY).catch(() => null);
  const today = dayKey();
  const yesterday = dayKey(new Date(Date.now() - 86400000));
  let s: Streak = raw ? JSON.parse(raw) : { last: '', count: 0 };
  if (s.last === today) return s.count;
  s = { last: today, count: s.last === yesterday ? s.count + 1 : 1 };
  await AsyncStorage.setItem(KEY, JSON.stringify(s)).catch(() => {});
  return s.count;
}
