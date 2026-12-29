import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { createFirstAdmin } from '../src/modules/auth/account-links.service.js';
import { app, createStaff, ctx, db, env, uniqueEmail, uniquePhone } from './support.js';

afterAll(() => db.$disconnect());

const post = (path: string, body: object) => request(app).post(`/api/auth/${path}`).send(body);
const login = (email: string, password: string) => post('login', { email, password });

/** Reads the newest emailed link of one kind, as its owner would. */
async function linkTo(email: string, type: string): Promise<string> {
  const row = await vi.waitFor(() =>
    db.notification.findFirstOrThrow({
      where: { recipient: email, type },
      orderBy: { createdAt: 'desc' },
    }),
  );
  return row.body.match(/#([\w-]+)/)![1]!;
}

async function createPatientAccount() {
  const email = uniqueEmail();
  const res = await post('signup/patient', {
    email,
    password: 'first password',
    name: 'Reset Tester',
    phone: uniquePhone(),
    dateOfBirth: '1990-01-01',
  });
  return { email, cookie: String(res.headers['set-cookie']).split(';')[0]!, body: res.body };
}

describe('forgotten password', () => {
  it('changes the password once and ends every session', async () => {
    const { email, cookie } = await createPatientAccount();
    expect((await post('forgot-password', { email: email.toUpperCase() })).status).toBe(204);
    const token = await linkTo(email, 'PASSWORD_RESET');

    const tries = await Promise.all([
      post('set-password', { token, password: 'second password' }),
      post('set-password', { token, password: 'second password' }),
    ]);
    expect(tries.map((res) => res.status).sort()).toEqual([204, 400]);
    expect((await login(email, 'first password')).status).toBe(401);
    expect((await login(email, 'second password')).status).toBe(200);
    const old = await request(app).post('/api/auth/refresh').set('Cookie', cookie);
    expect(old.status).toBe(401);
  });

  it('gives the same answer for an unknown address, and sends nothing', async () => {
    const email = uniqueEmail();
    expect((await post('forgot-password', { email })).status).toBe(204);
    expect(await db.notification.count({ where: { recipient: email } })).toBe(0);
  });

  it('refuses an expired link, a replaced link, and a link for something else', async () => {
    const { email } = await createPatientAccount();
    const staff = await createStaff('FINANCE');
    await staff.api.post('/auth/resend-confirmation').expect(204);
    const confirmation = await linkTo(staff.email, 'EMAIL_CONFIRMATION');
    const use = (token: string) => post('set-password', { token, password: 'second password' });
    expect((await use(confirmation)).status).toBe(400);

    await post('forgot-password', { email });
    const first = await linkTo(email, 'PASSWORD_RESET');
    await post('forgot-password', { email });
    const second = await vi.waitFor(async () => {
      const token = await linkTo(email, 'PASSWORD_RESET');
      if (token === first) throw new Error('not replaced yet');
      return token;
    });
    expect((await use(first)).status).toBe(400);
    await db.accountToken.updateMany({
      where: { user: { email } },
      data: { expiresAt: new Date(0) },
    });
    expect((await use(second)).status).toBe(400);
  });

  it('does not reopen a suspended account', async () => {
    const person = await createStaff('FINANCE');
    await post('forgot-password', { email: person.email });
    const token = await linkTo(person.email, 'PASSWORD_RESET');
    await db.user.update({ where: { id: person.userId }, data: { status: 'SUSPENDED' } });
    expect((await post('set-password', { token, password: 'new password' })).status).toBe(400);
  });
});

describe('email confirmation', () => {
  it('is asked of staff, and shows on the account once used', async () => {
    const staff = await createStaff('FINANCE');
    const isConfirmed = async () => (await staff.api.get('/auth/me')).body.emailConfirmed;
    expect(await isConfirmed()).toBe(false);
    await staff.api.post('/auth/resend-confirmation').expect(204);
    const token = await linkTo(staff.email, 'EMAIL_CONFIRMATION');
    expect((await post('confirm-email', { token })).status).toBe(204);
    expect(await isConfirmed()).toBe(true);
  });

  it('is never asked of patients', async () => {
    const { email, body } = await createPatientAccount();
    expect(body.user.emailConfirmed).toBe(true);
    expect(await db.notification.count({ where: { recipient: email } })).toBe(0);
  });
});

describe('staff emails', () => {
  it('tells new staff the decision', async () => {
    const admin = await createStaff('ADMIN');
    const [yes, no] = await Promise.all([
      createStaff('FINANCE', { status: 'PENDING' }),
      createStaff('FINANCE', { status: 'PENDING' }),
    ]);
    const decide = (staffId: string, body: object) =>
      admin.api.post(`/staff/${staffId}/decision`).send(body).expect(204);
    await decide(yes.staffId, { decision: 'APPROVE' });
    await decide(no.staffId, { decision: 'REJECT', reason: 'Certificate is not readable' });
    const typeFor = async (recipient: string) =>
      (await db.notification.findFirstOrThrow({ where: { recipient } })).type;
    expect(await typeFor(yes.email)).toBe('ACCOUNT_APPROVED');
    expect(await typeFor(no.email)).toBe('ACCOUNT_REJECTED');
  });
});

describe('admins', () => {
  it('can invite another, who chooses a password', async () => {
    const admin = await createStaff('ADMIN');
    const email = uniqueEmail();
    await admin.api.post('/staff/admins').send({ name: 'Second Admin', email }).expect(201);
    expect((await admin.api.post('/staff/admins').send({ name: 'Again', email })).status).toBe(409);
    const token = await linkTo(email, 'ADMIN_INVITED');
    await post('set-password', { token, password: 'my own password' }).expect(204);
    expect((await login(email, 'my own password')).body.user.role).toBe('ADMIN');
  });

  it('cannot suspend each other at the same moment', async () => {
    const [a, b] = await Promise.all([createStaff('ADMIN'), createStaff('ADMIN')]);
    const suspend = { decision: 'SUSPEND', reason: 'Testing' };
    await Promise.all([
      a.api.post(`/staff/${b.staffId}/decision`).send(suspend),
      b.api.post(`/staff/${a.staffId}/decision`).send(suspend),
    ]);
    const active = { id: { in: [a.userId, b.userId] }, status: 'ACTIVE' as const };
    expect(await db.user.count({ where: active })).toBe(1);
  });

  it('cannot read sign-in links when real email is used', async () => {
    const { email } = await createPatientAccount();
    await post('forgot-password', { email });
    const token = await linkTo(email, 'PASSWORD_RESET');
    const admin = await createStaff('ADMIN');
    const auth = (await admin.api.get('/auth/me')).request.get('Authorization');
    const real = createApp({ ...ctx, env: { ...env, EMAIL_MODE: 'brevo' } });
    const res = await request(real)
      .get('/api/notifications?pageSize=100')
      .set('Authorization', String(auth));
    expect(res.status).toBe(200);
    expect(res.text).toContain(email);
    expect(res.text).not.toContain(token);
  });

  it('are created from settings only when there is none', async () => {
    const email = uniqueEmail();
    await createStaff('ADMIN');
    const withSettings = {
      ...ctx,
      env: { ...env, INITIAL_ADMIN_EMAIL: email, INITIAL_ADMIN_PASSWORD: 'a long password' },
    };
    await createFirstAdmin(withSettings);
    expect(await db.user.count({ where: { email } })).toBe(0);

    // The same steps where no admin exists, inside a transaction that is undone. Its fixed
    // snapshot hides the admins that other tests create meanwhile.
    await expect(
      db.$transaction(
        async (tx) => {
          await tx.user.updateMany({ where: { role: 'ADMIN' }, data: { role: 'FINANCE' } });
          const inner = Object.assign(Object.create(tx), {
            $transaction: (work: (client: typeof tx) => unknown) => work(tx),
          });
          await createFirstAdmin({ ...withSettings, db: inner });
          const created = await tx.user.findUniqueOrThrow({ where: { email } });
          expect(created).toMatchObject({ role: 'ADMIN', status: 'ACTIVE' });
          throw new Error('undo');
        },
        { isolationLevel: 'RepeatableRead' },
      ),
    ).rejects.toThrow('undo');
  });

  it('refuses a short first password in the settings', () => {
    const load = () =>
      loadEnv({
        DATABASE_URL: 'postgresql://user@localhost/medaxis',
        JWT_SECRET: 'x'.repeat(32),
        INITIAL_ADMIN_EMAIL: 'admin@example.test',
        INITIAL_ADMIN_PASSWORD: 'short',
      });
    expect(load).toThrow(/INITIAL_ADMIN_PASSWORD/);
  });
});
