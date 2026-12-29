import { dhakaDay } from '../../lib/format';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface Week {
  /** The first day of the week, at midnight UTC. */
  start: Date;
  visits: number;
  labs: number;
}

/** Counts by Dhaka day for the last few weeks. The last one ends today. */
export function weeklyActivity(
  visits: string[],
  labs: string[],
  weeks = 6,
  now = new Date(),
): Week[] {
  const dayNumber = (value: string | Date) => Date.parse(dhakaDay(value)) / DAY_MS;
  const today = dayNumber(now);
  const result = Array.from({ length: weeks }, (_, index) => ({
    start: new Date((today - (weeks - index) * 7 + 1) * DAY_MS),
    visits: 0,
    labs: 0,
  }));
  const add = (values: string[], key: 'visits' | 'labs') => {
    for (const value of values) {
      const age = today - dayNumber(value);
      const week = result[weeks - 1 - Math.floor(age / 7)];
      if (age >= 0 && week) week[key]++;
    }
  };
  add(visits, 'visits');
  add(labs, 'labs');
  return result;
}
