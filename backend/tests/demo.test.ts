import { afterAll, expect, it } from 'vitest';
import { seedActivity } from '../src/seed/demo-activity.js';
import { DEMO_PASSWORD, seedDemo } from '../src/seed/demo.js';
import request from 'supertest';
import { app, ctx, db } from './support.js';

afterAll(() => db.$disconnect());

it('creates demo people and sessions once, and they can sign in', async () => {
  await Promise.all([seedDemo(ctx), seedDemo(ctx)]);
  const sessions = { doctor: { bmdcNumber: 'BMDC-41209' } };
  const planned = await db.session.count({ where: sessions });
  expect(planned).toBe(8);
  await seedDemo(ctx);
  expect(await db.session.count({ where: sessions })).toBe(8);

  for (const login of [
    'admin',
    'nusrat',
    'reception',
    'lab',
    'pathologist',
    'finance',
    'patient',
  ]) {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: `${login}@medaxis.example`, password: DEMO_PASSWORD });
    expect(res.status, login).toBe(200);
  }
  // Other tests have already created appointments, so this must leave everything alone.
  await seedActivity(ctx);
});
