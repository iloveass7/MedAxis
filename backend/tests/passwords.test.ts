import { expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../src/modules/auth/passwords.js';

it('accepts the right password only, and never produces the same hash twice', async () => {
  const [first, second] = await Promise.all([
    hashPassword('পাসওয়ার্ড 1'),
    hashPassword('পাসওয়ার্ড 1'),
  ]);
  expect(first).not.toBe(second);
  expect(await verifyPassword(first, 'পাসওয়ার্ড 1')).toBe(true);
  expect(await verifyPassword(first, 'পাসওয়ার্ড 2')).toBe(false);
  expect(await verifyPassword('not a hash', 'anything')).toBe(false);
});
