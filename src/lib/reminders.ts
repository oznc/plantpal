import * as Notifications from 'expo-notifications';
import { isAway } from './care';
import { atTime, today } from './dates';
import { planReminders } from './reminderPlan';
import { currentHoliday, listPlants } from './repo';
import { currentSettings } from './settings';

// Watering reminders are scheduled on the phone itself, so they arrive with the app closed and without internet.
// One reminder a day lists what needs water. They are planned again after every change.

const CHANNEL = 'watering';
const DAYS_AHEAD = 60;

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function allowReminders(): Promise<boolean> {
  await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Watering reminders', importance: Notifications.AndroidImportance.DEFAULT });
  const now = await Notifications.getPermissionsAsync();
  return now.granted || (await Notifications.requestPermissionsAsync()).granted;
}

let running = false;
let again = false;

export async function updateReminders(): Promise<void> {
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    do {
      again = false;
      const { reminders, reminderTime } = currentSettings();
      await Notifications.cancelAllScheduledNotificationsAsync();
      if (!reminders || !(await Notifications.getPermissionsAsync()).granted) continue;
      const [plants, holiday] = await Promise.all([listPlants(), currentHoliday()]);
      const list = planReminders(plants.map((p) => ({ name: p.name, nextWater: p.plan.nextWater })), today(), DAYS_AHEAD, (d) => (holiday ? isAway(holiday, d) : false));
      for (const r of list) {
        const date = atTime(r.day, reminderTime);
        if (date.getTime() <= Date.now()) continue;
        await Notifications.scheduleNotificationAsync({
          content: { title: r.names.length === 1 ? `${r.names[0]} needs water` : `${r.names.length} plants need water`, body: r.names.length === 1 ? 'Tap to mark it as watered.' : r.names.join(', ') },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL },
        });
      }
    } while (again);
  } catch (e) {
    console.warn('[reminders]', e);
  } finally {
    running = false;
  }
}
