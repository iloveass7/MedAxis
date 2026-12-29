import { expect, it } from 'vitest';
import { weeklyActivity } from './activity';

it('counts by Dhaka day, in weeks that end today', () => {
  const now = new Date('2026-12-29T06:00:00Z');
  const weeks = weeklyActivity(
    [
      '2026-12-28T20:00:00Z', // Already the 29th in Dhaka
      '2026-12-22T18:30:00Z', // The 23rd in Dhaka, the first day of this week
      '2026-12-22T10:00:00Z', // The 22nd, so last week
      '2026-12-30T10:00:00Z', // Not yet
      '2026-01-01T10:00:00Z', // Too old
    ],
    ['2026-12-29T01:00:00Z'],
    2,
    now,
  );
  expect(weeks.map(({ visits, labs }) => [visits, labs])).toEqual([
    [1, 0],
    [2, 1],
  ]);
  expect(weeks[1]!.start.toISOString()).toBe('2026-12-23T00:00:00.000Z');
});
