import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { DAY_MS, dhakaDay, dhakaTime } from '../src/lib/dhaka-time.js';
import {
  app,
  book,
  createBranch,
  createClinic,
  createPatient,
  createSession,
  createStaff,
  db,
} from './support.js';

afterAll(() => db.$disconnect());

const createPatients = (count: number) =>
  Promise.all(Array.from({ length: count }, () => createPatient()));

describe('booking', () => {
  it('gives 20 patients who book 10 places at once exactly 10 different serials', async () => {
    const [{ session }, patients] = await Promise.all([
      createClinic({ capacity: 10 }),
      createPatients(20),
    ]);
    const results = await Promise.all(patients.map(({ api }) => book(api, session.id)));

    const booked = results.filter((res) => res.status === 201);
    const refused = results.filter((res) => res.status === 409);
    expect(booked.map((res) => res.body.serialNo).sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(refused).toHaveLength(10);
    expect(refused.every((res) => res.body.error.code === 'SESSION_FULL')).toBe(true);
  });

  it('returns the first booking when a request is repeated, even at the same moment', async () => {
    const [{ session }, patient] = await Promise.all([createClinic(), createPatient()]);
    const key = randomUUID();
    const results = await Promise.all([1, 2, 3].map(() => book(patient.api, session.id, key)));
    expect(new Set(results.map((res) => res.body.id)).size).toBe(1);
    expect(await db.appointment.count({ where: { sessionId: session.id } })).toBe(1);
  });

  it('gives a patient one serial per session, even from two devices', async () => {
    const [{ session }, patient] = await Promise.all([createClinic(), createPatient()]);
    const results = await Promise.all([
      book(patient.api, session.id),
      book(patient.api, session.id),
    ]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
  });

  it('reuses a cancelled serial until the queue has passed it', async () => {
    const { session, desk, doctor } = await createClinic();
    const [a, b, c, d] = await createPatients(4);
    const first = await book(a!.api, session.id);
    const second = await book(b!.api, session.id);

    await a!.api.post(`/appointments/${first.body.id}/cancel`).send({}).expect(204);
    const again = await book(c!.api, session.id);
    expect(again.body.serialNo).toBe(1);

    await desk.api.post(`/appointments/${second.body.id}/check-in`).expect(204);
    await doctor.api
      .post(`/sessions/${session.id}/call-next`)
      .send({ currentAppointmentId: null })
      .expect(200);
    await c!.api.post(`/appointments/${again.body.id}/cancel`).send({}).expect(204);
    expect((await book(d!.api, session.id)).body.serialNo).toBe(3);
  });

  it('refuses a session that has ended', async () => {
    const { doctor, branch } = await createClinic();
    const patient = await createPatient();
    const yesterday = new Date(dhakaTime(dhakaDay(new Date())).getTime() - DAY_MS);
    const past = await createSession(doctor.doctorId, branch.id, { startsAt: yesterday });
    expect((await book(patient.api, past.id)).body.error.code).toBe('SESSION_ENDED');
  });

  it('needs an idempotency key', async () => {
    const [{ session }, patient] = await Promise.all([createClinic(), createPatient()]);
    const res = await patient.api.post(`/sessions/${session.id}/appointments`).send({});
    expect(res.status).toBe(400);
  });
});

describe('who may book', () => {
  it('lets the desk book a walk-in, but only in its own branch', async () => {
    const [here, elsewhere, walkIn] = await Promise.all([
      createClinic(),
      createClinic(),
      createPatient({ login: false }),
    ]);
    const body = { patientId: walkIn.patientId };
    expect((await book(here.desk.api, here.session.id, undefined, body)).status).toBe(201);
    expect((await book(here.desk.api, elsewhere.session.id, undefined, body)).status).toBe(403);
  });

  it('ignores a patient ID sent by another patient', async () => {
    const [{ session }, me, other] = await Promise.all([
      createClinic(),
      createPatient(),
      createPatient(),
    ]);
    const res = await book(me.api, session.id, undefined, { patientId: other.patientId });
    expect(res.body.patientId).toBe(me.patientId);
  });

  it('hides one patient’s appointment from another', async () => {
    const [{ session }, me, other] = await Promise.all([
      createClinic(),
      createPatient(),
      createPatient(),
    ]);
    const { id } = (await book(me.api, session.id)).body;
    expect((await other.api.get(`/appointments/${id}/live`)).status).toBe(404);
    expect((await other.api.post(`/appointments/${id}/cancel`).send({})).status).toBe(404);
  });
});

describe('sessions', () => {
  const tomorrow = dhakaDay(new Date(Date.now() + DAY_MS));
  const plan = (doctorId: string, branchId: string, from = 10, to = 12) => ({
    doctorId,
    branchId,
    room: '101',
    startsAt: dhakaTime(tomorrow, from),
    endsAt: dhakaTime(tomorrow, to),
    slotMinutes: 10,
    capacity: 12,
  });

  it('stops overlapping sessions, even at different branches and at the same moment', async () => {
    const [{ doctor, branch }, other] = await Promise.all([createClinic(), createBranch()]);
    const results = await Promise.all([
      doctor.api.post('/sessions').send(plan(doctor.doctorId, branch.id)),
      doctor.api.post('/sessions').send(plan(doctor.doctorId, other.id, 11, 13)),
    ]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(results.find((res) => res.status === 409)!.body.error.code).toBe('DOCTOR_BUSY');
  });

  it('refuses more patients than the time allows', async () => {
    const { doctor, branch } = await createClinic();
    const res = await doctor.api
      .post('/sessions')
      .send({ ...plan(doctor.doctorId, branch.id), capacity: 13 });
    expect(res.body.error.details[0].field).toBe('capacity');
  });

  it('lets a receptionist publish only for assigned doctors', async () => {
    const [{ desk, doctor, branch }, stranger] = await Promise.all([
      createClinic(),
      createStaff('DOCTOR'),
    ]);
    const mine = await desk.api.post('/sessions').send(plan(doctor.doctorId, branch.id));
    const others = await desk.api.post('/sessions').send(plan(stranger.doctorId, branch.id));
    expect([mine.status, others.status]).toEqual([201, 403]);
  });
});

describe('finding a doctor', () => {
  it('needs no account, and offers other branches when the chosen one has no session', async () => {
    const [{ doctor, session, branch }, empty] = await Promise.all([
      createClinic(),
      createBranch(),
    ]);
    const search = async (branchId: string) => {
      const res = await request(app).get(`/api/doctors?branchId=${branchId}`).expect(200);
      return res.body.find((found: { id: string }) => found.id === doctor.doctorId);
    };
    expect((await search(branch.id)).sessions[0]).toMatchObject({
      id: session.id,
      matches: true,
      placesLeft: 10,
      nextSerial: 1,
    });
    expect((await search(empty.id)).sessions[0]).toMatchObject({ id: session.id, matches: false });
  });

  it('opens one doctor by ID, but not one who is suspended', async () => {
    const [{ doctor }] = await Promise.all([createClinic(), createClinic()]);
    const open = async () =>
      (await request(app).get(`/api/doctors?doctorId=${doctor.doctorId}`).expect(200)).body;
    expect(await open()).toMatchObject([{ id: doctor.doctorId }]);
    await db.user.update({ where: { id: doctor.userId }, data: { status: 'SUSPENDED' } });
    expect(await open()).toEqual([]);
  });
});

describe('patients at the desk', () => {
  it('finds a patient registered at another branch, with basic details only', async () => {
    const [here, elsewhere] = await Promise.all([createClinic(), createClinic()]);
    const phone = '01755512345';
    const details = {
      name: `Walk In ${randomUUID()}`,
      phone,
      dateOfBirth: '1980-02-03',
      email: null,
    };
    const created = await elsewhere.desk.api.post('/patients').send(details).expect(201);

    const found = await here.desk.api.get(`/patients?search=${created.body.patientCode}`);
    expect(found.body[0].name).toBe(details.name);
    expect(found.body[0]).not.toHaveProperty('allergies');

    const again = await here.desk.api.post('/patients').send(details);
    expect(again.body.error.code).toBe('PATIENT_EXISTS');
  });

  it('does not let patients or doctors search the patient list', async () => {
    const [patient, doctor] = await Promise.all([createPatient(), createStaff('DOCTOR')]);
    expect((await patient.api.get('/patients?search=Test')).status).toBe(403);
    expect((await doctor.api.get('/patients?search=Test')).status).toBe(403);
  });
});
