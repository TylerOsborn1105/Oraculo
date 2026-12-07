import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { market } from '@/markets';

const CHANNEL = 'daily-card';
const HOUR = 8;
const EVENING = 20;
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
export async function scheduleDaily(name?: string, doneToday = false) {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    const pick = (ls: string[]) => (name ? ls : ls.filter((l) => !l.includes('{name}')));
    const lines = pick(market.notifications);
    const evening = pick(market.eveningNotifications);
    // 8pm rescue ping. Each one is dropped (by id) as soon as that day's card is opened.
    for (let i = doneToday ? 1 : 0; i <= DAYS_AHEAD; i++) {
      const when = new Date();
      when.setDate(when.getDate() + i);
      when.setHours(EVENING, 0, 0, 0);
      if (when.getTime() <= Date.now() || evening.length === 0) continue;
      await Notifications.scheduleNotificationAsync({
        identifier: eveningId(when),
        content: { title: market.persona.name, body: evening[i % evening.length].replace('{name}', name ?? '') },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL },
      });
    }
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

function eveningId(d: Date) {
  return `evening-${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/** Today's card is open: no need to nag tonight. */
export async function clearTonight() {
  await Notifications.cancelScheduledNotificationAsync(eveningId(new Date())).catch(() => {});
}

export async function cancelDaily() {
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
}
