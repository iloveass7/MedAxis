import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';

const JWT_SECRET = 'x'.repeat(32);

describe('loadEnv', () => {
  it('applies defaults', () => {
    const env = loadEnv({ DATABASE_URL: 'postgresql://user@localhost/medaxis', JWT_SECRET });
    expect(env.PORT).toBe(4000);
  });

  it('names the bad setting without printing its value', () => {
    const load = () =>
      loadEnv({ DATABASE_URL: 'mysql://user:hunter2@localhost/medaxis', JWT_SECRET });
    expect(load).toThrow(/DATABASE_URL/);
    expect(load).not.toThrow(/hunter2/);
  });
});
