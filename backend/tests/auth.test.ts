import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  app,
  createBranch,
  createPatient,
  createStaff,
  ctx,
  db,
  uniqueEmail,
  uniquePhone,
} from './support.js';

afterAll(() => db.$disconnect());

const password = 'correct horse';
const pdf = Buffer.from('%PDF-1.4 fictional certificate').toString('base64');

const newPatient = (email = uniqueEmail()) => ({
  email,
  password,
  name: 'Farhana Rahman',
  phone: uniquePhone(),
  dateOfBirth: '1992-08-14',
});
const newDoctor = (changes = {}) => ({
  role: 'DOCTOR',
  email: uniqueEmail(),
  password,
  name: 'Dr. Test',
  phone: uniquePhone(),
  bmdcNumber: uniqueEmail().slice(0, 20),
  specialty: 'Neurology',
  certificate: { fileName: 'bmdc.pdf', contentBase64: pdf },
  ...changes,
});

const post = (path: string, body: object) => request(app).post(`/api${path}`).send(body);
const cookieOf = (res: request.Response) => String(res.headers['set-cookie']).split(';')[0]!;
const refresh = (cookie: string) => request(app).post('/api/auth/refresh').set('Cookie', cookie);

describe('patient sign-up and sign-in', () => {
  it('signs a new patient in and never returns the password hash', async () => {
    const res = await post('/auth/signup/patient', newPatient());
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ role: 'PATIENT', name: 'Farhana Rahman' });
    expect(res.body.user.patientCode).toMatch(/^PT-\d+$/);
    expect(res.text).not.toContain('argon2');
    expect(res.headers['set-cookie']![0]).toMatch(/HttpOnly.*SameSite=Strict/);
  });

  it('treats an email as the same whatever its letter case', async () => {
    const email = uniqueEmail();
    await post('/auth/signup/patient', newPatient(email));
    expect((await post('/auth/signup/patient', newPatient(email.toUpperCase()))).status).toBe(409);
    expect((await post('/auth/login', { email: email.toUpperCase(), password })).status).toBe(200);
  });

  it('gives the same answer for an unknown email and a wrong password', async () => {
    const email = uniqueEmail();
    await post('/auth/signup/patient', newPatient(email));
    const wrong = await post('/auth/login', { email, password: 'wrong' });
    const unknown = await post('/auth/login', { email: uniqueEmail(), password: 'wrong' });
    expect(wrong.status).toBe(401);
    expect(unknown.body.error.message).toBe(wrong.body.error.message);
  });

  it('blocks repeated wrong passwords', async () => {
    const limited = createApp({ ...ctx, rateLimits: true });
    const tryLogin = () =>
      request(limited)
        .post('/api/auth/login')
        .send({ email: 'someone@example.test', password: 'wrong' });
    for (let i = 0; i < 10; i++) expect((await tryLogin()).status).toBe(401);
    expect((await tryLogin()).status).toBe(429);
  });
});

describe('sessions', () => {
  it('swaps the refresh token each time', async () => {
    const first = cookieOf(await post('/auth/signup/patient', newPatient()));
    const res = await refresh(first);
    expect(res.status).toBe(200);
    expect(cookieOf(res)).not.toBe(first);
  });

  it('ends every session when an old refresh token is used again', async () => {
    const signUp = await post('/auth/signup/patient', newPatient());
    const first = cookieOf(signUp);
    const second = cookieOf(await refresh(first));
    await db.refreshToken.updateMany({
      where: { userId: signUp.body.user.userId, revokedAt: { not: null } },
      data: { revokedAt: new Date(Date.now() - 60_000) },
    });
    expect((await refresh(first)).status).toBe(401);
    expect((await refresh(second)).status).toBe(401);
  });

  it('allows two tabs to refresh at the same moment', async () => {
    const cookie = cookieOf(await post('/auth/signup/patient', newPatient()));
    const results = await Promise.all([refresh(cookie), refresh(cookie)]);
    expect(results.map((res) => res.status)).toEqual([200, 200]);
  });

  it('cannot be continued after signing out', async () => {
    const cookie = cookieOf(await post('/auth/signup/patient', newPatient()));
    await request(app).post('/api/auth/logout').set('Cookie', cookie).expect(204);
    expect((await refresh(cookie)).status).toBe(401);
  });

  it('rejects a made-up access token', async () => {
    const res = await request(app).get('/api/auth/me').set('Authorization', 'Bearer made.up.token');
    expect(res.status).toBe(401);
  });
});

describe('staff approval', () => {
  const staffIdOf = async (email: string) =>
    (await db.staffProfile.findFirstOrThrow({ where: { user: { email } } })).id;

  it('keeps a new doctor out until an admin approves', async () => {
    const admin = await createStaff('ADMIN');
    const doctor = newDoctor();
    expect((await post('/auth/signup/staff', doctor)).body).toEqual({ status: 'PENDING' });

    const early = await post('/auth/login', doctor);
    expect(early.status).toBe(403);
    expect(early.body.error.code).toBe('ACCOUNT_PENDING');

    const staffId = await staffIdOf(doctor.email);
    await admin.api.post(`/staff/${staffId}/decision`).send({ decision: 'APPROVE' }).expect(204);
    expect((await post('/auth/login', doctor)).status).toBe(200);

    const log = await db.auditLog.findFirstOrThrow({
      where: { action: 'STAFF_APPROVED', actorId: admin.userId },
    });
    expect(log).toMatchObject({ before: { status: 'PENDING' }, after: { status: 'ACTIVE' } });
  });

  it('gives a pending account no access, even with a valid token', async () => {
    const pending = await createStaff('RECEPTIONIST', { status: 'PENDING' });
    expect((await pending.api.get('/auth/me')).status).toBe(401);
  });

  it('refuses a suspended account while its access token is still valid', async () => {
    const [admin, finance] = await Promise.all([createStaff('ADMIN'), createStaff('FINANCE')]);
    expect((await finance.api.get('/auth/me')).status).toBe(200);
    await admin.api
      .post(`/staff/${finance.staffId}/decision`)
      .send({ decision: 'SUSPEND', reason: 'Left the company' })
      .expect(204);
    expect((await finance.api.get('/auth/me')).status).toBe(401);
  });

  it('lets only one of two admins decide', async () => {
    const [a, b, pending] = await Promise.all([
      createStaff('ADMIN'),
      createStaff('ADMIN'),
      createStaff('FINANCE', { status: 'PENDING' }),
    ]);
    const path = `/staff/${pending.staffId}/decision`;
    const results = await Promise.all([
      a.api.post(path).send({ decision: 'APPROVE' }),
      b.api.post(path).send({ decision: 'REJECT', reason: 'Not verified' }),
    ]);
    expect(results.map((res) => res.status).sort()).toEqual([204, 409]);
  });

  it('needs a reason to reject', async () => {
    const admin = await createStaff('ADMIN');
    const pending = await createStaff('FINANCE', { status: 'PENDING' });
    const res = await admin.api
      .post(`/staff/${pending.staffId}/decision`)
      .send({ decision: 'REJECT' });
    expect(res.status).toBe(400);
  });

  it('does not let anyone sign up as an admin', async () => {
    const res = await post('/auth/signup/staff', newDoctor({ role: 'ADMIN' }));
    expect(res.status).toBe(400);
  });

  it('checks what the certificate really is', async () => {
    const contentBase64 = Buffer.from('<script>alert(1)</script>').toString('base64');
    const res = await post(
      '/auth/signup/staff',
      newDoctor({ certificate: { fileName: 'bmdc.pdf', contentBase64 } }),
    );
    expect(res.body.error.code).toBe('FILE_TYPE');
  });

  it('keeps one head per department in each branch', async () => {
    const [admin, branch] = await Promise.all([createStaff('ADMIN'), createBranch()]);
    const department = await db.department.create({ data: { name: uniqueEmail() } });
    const people = await Promise.all([
      createStaff('FINANCE', { branchId: branch.id }),
      createStaff('FINANCE', { branchId: branch.id }),
    ]);
    await db.staffProfile.updateMany({
      where: { id: { in: people.map((person) => person.staffId) } },
      data: { departmentId: department.id },
    });
    await Promise.all(
      people.map((person) =>
        admin.api.put(`/staff/${person.staffId}/department-head`).send({ isDeptHead: true }),
      ),
    );
    const heads = await db.staffProfile.count({
      where: { departmentId: department.id, isDeptHead: true },
    });
    expect(heads).toBe(1);
  });
});

describe('access', () => {
  it('keeps admin pages for admins', async () => {
    const [patient, doctor] = await Promise.all([createPatient(), createStaff('DOCTOR')]);
    for (const path of ['/staff', '/audit-logs']) {
      expect((await request(app).get(`/api${path}`)).status).toBe(401);
      expect((await patient.api.get(path)).status).toBe(403);
      expect((await doctor.api.get(path)).status).toBe(403);
    }
    const branch = { name: uniqueEmail(), address: null, latitude: 23, longitude: 90 };
    expect((await patient.api.post('/branches').send(branch)).status).toBe(403);
  });

  it('records which profile fields changed, without copying medical notes', async () => {
    const patient = await createPatient();
    const res = await patient.api.put('/patients/me').send({
      name: 'Test Patient',
      phone: patient.phone,
      dateOfBirth: '1990-01-01',
      gender: 'FEMALE',
      bloodGroup: 'O+',
      address: null,
      emergencyContact: '',
      allergies: ['Penicillin'],
      chronicConditions: null,
      medications: null,
    });
    expect(res.status).toBe(200);
    expect(res.body.allergies).toEqual(['Penicillin']);

    const log = await db.auditLog.findFirstOrThrow({
      where: { action: 'PATIENT_PROFILE_UPDATED', entityId: patient.patientId },
    });
    expect(log.after).toEqual({ changedFields: ['gender', 'bloodGroup', 'allergies'] });
  });

  it('shows an admin who did what', async () => {
    const admin = await createStaff('ADMIN');
    const name = uniqueEmail();
    await admin.api
      .post('/branches')
      .send({ name, address: null, latitude: 23, longitude: 90 })
      .expect(201);
    const res = await admin.api.get(`/audit-logs?search=${admin.email}`);
    expect(res.body.items[0]).toMatchObject({
      action: 'BRANCH_CREATED',
      branch: name,
      actor: { name: 'Test ADMIN', role: 'ADMIN' },
    });
  });
});
