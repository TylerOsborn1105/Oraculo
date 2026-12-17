import AsyncStorage from '@react-native-async-storage/async-storage';

/** Set once the person has pulled a carta do dia. Home shows the earned badge from this. */
export const FIRST_DRAW_BADGE_KEY = 'badge_primeira_tiragem_v1';

export async function markFirstDraw(): Promise<void> {
  await AsyncStorage.setItem(FIRST_DRAW_BADGE_KEY, '1').catch(() => {});
}

export async function hasFirstDrawBadge(): Promise<boolean> {
  const v = await AsyncStorage.getItem(FIRST_DRAW_BADGE_KEY).catch(() => null);
  return v === '1';
}
