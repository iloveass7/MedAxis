// Bangladesh is always six hours ahead of UTC and has no daylight saving time.
const OFFSET_MS = 6 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

/** The calendar day in Dhaka, such as 2026-12-29. */
export const dhakaDay = (time: Date): string =>
  new Date(time.getTime() + OFFSET_MS).toISOString().slice(0, 10);

/** The moment a Dhaka day reaches the given hour. */
export const dhakaTime = (day: string, hour = 0, minute = 0): Date =>
  new Date(Date.parse(`${day}T00:00:00Z`) - OFFSET_MS + (hour * 60 + minute) * 60_000);

const inDhaka = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', ...options });
const dayFormat = inDhaka({ weekday: 'long', day: 'numeric', month: 'long' });
const timeFormat = inDhaka({ hour: 'numeric', minute: '2-digit', hour12: true });

export const formatDhaka = (time: Date): string =>
  `${dayFormat.format(time)}, ${timeFormat.format(time)}`;
