// @vitest-environment node
import { expect, it } from 'vitest';
import { axisTicks } from './scale';

it('uses round steps that cover the largest value', () => {
  expect(axisTicks(37)).toEqual([0, 10, 20, 30, 40]);
  expect(axisTicks(3)).toEqual([0, 1, 2, 3]);
  expect(axisTicks(48_300)).toEqual([0, 20_000, 40_000, 60_000]);
  expect(axisTicks(0)).toEqual([0, 1]);
});
