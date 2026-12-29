import { afterAll, expect, it } from 'vitest';
import { seedActivity } from '../src/seed/demo-activity.js';
import { seedMore } from '../src/seed/demo-more.js';
import { seedToday } from '../src/seed/demo-today.js';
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

it('adds history and a working day once, by the same rules as real people', async () => {
  await seedDemo(ctx);
  const count = async () => ({
    staff: await db.user.count({ where: { email: { endsWith: '.uttara@medaxis.example' } } }),
    visits: await db.appointment.count({
      where: { session: { doctor: { bmdcNumber: 'BMDC-39655' } } },
    }),
    lab: await db.labOrder.count({ where: { idempotencyKey: { startsWith: 'demo-lab-' } } }),
  });
  await seedMore(ctx);
  await seedToday(ctx);
  const first = await count();
  expect(first.staff).toBe(4);
  expect(first.visits).toBeGreaterThan(80);
  expect(first.lab).toBe(18);

  // Every stage of the lab has work in it.
  const stages = await db.labOrderItem.groupBy({
    by: ['stage'],
    where: { order: { idempotencyKey: { startsWith: 'demo-lab-' } } },
  });
  expect(stages).toHaveLength(6);

  await seedMore(ctx);
  await seedToday(ctx);
  expect(await count()).toEqual(first);
}, 60_000);
