import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { market } from '@/markets';

const CHANNEL = 'daily-card';
const HOUR = 8;
const DAYS_AHEAD = 14;

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export async function askPermission(): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: market.strings.settings.notifications,
        importance: AndroidImportance.DEFAULT,
      });
    }
    const { granted } = await Notifications.requestPermissionsAsync();
    return granted;
  } catch {
    return false;
  }
}

/**
 * Schedules the next two weeks of 8am "carta do dia" pings, each with a different line in the
 * persona's voice (a repeating trigger can only repeat one message). Re-run on every app open.
 */
export async function scheduleDaily(name?: string) {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    const lines = name ? market.notifications : market.notifications.filter((l) => !l.includes('{name}'));
    const start = Math.floor(Date.now() / 86400000);
    for (let i = 1; i <= DAYS_AHEAD; i++) {
      const when = new Date();
      when.setDate(when.getDate() + i);
      when.setHours(HOUR, 0, 0, 0);
      const line = lines[(start + i) % lines.length].replace('{name}', name ?? '');
      await Notifications.scheduleNotificationAsync({
        content: { title: market.persona.name, body: line },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL },
      });
    }
  } catch {
    /* notifications are best-effort */
  }
}

export async function cancelDaily() {
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
}
