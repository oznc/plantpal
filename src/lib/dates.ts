// Care dates are plain calendar days ('YYYY-MM-DD') in the phone's own time zone, so nothing shifts around midnight.

const pad = (n: number) => String(n).padStart(2, '0');

export function dayOf(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function today(): string {
  return dayOf(new Date());
}

function utc(day: string): number {
  return Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10));
}

export function addDays(day: string, n: number): string {
  return new Date(utc(day) + n * 864e5).toISOString().slice(0, 10);
}

/** Whole days from a to b (positive when b is later). */
export function daysBetween(a: string, b: string): number {
  return Math.round((utc(b) - utc(a)) / 864e5);
}

export function maxDay(...days: (string | null | undefined)[]): string | null {
  return days.filter((d): d is string => Boolean(d)).sort().pop() ?? null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function formatDay(day: string, weekday = false): string {
  const text = `${+day.slice(8, 10)} ${MONTHS[+day.slice(5, 7) - 1]} ${day.slice(0, 4)}`;
  return weekday ? `${WEEKDAYS[new Date(utc(day)).getUTCDay()]} ${text}` : text;
}

/** The phone's local date and time at which a day's reminder goes off. */
export function atTime(day: string, time: string): Date {
  return new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10), +time.slice(0, 2), +time.slice(3, 5));
}
