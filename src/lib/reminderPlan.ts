import { addDays } from './dates';

export type Reminder = { day: string; names: string[] };

/** The days with a reminder: every plant that is due, until it is watered, and none during a holiday. */
export function planReminders(
  plants: { name: string; nextWater: string }[], from: string, days: number, away: (day: string) => boolean,
): Reminder[] {
  const list: Reminder[] = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(from, i);
    const names = plants.filter((p) => p.nextWater <= day).map((p) => p.name);
    if (names.length > 0 && !away(day)) list.push({ day, names });
  }
  return list;
}
