import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import type { AppContext } from '../src/lib/context.js';
import { DAY_MS, dhakaDay, dhakaTime } from '../src/lib/dhaka-time.js';
import {
  MAX_ATTEMPTS,
  queueNotifications,
  queueReminders,
  sendDueNotifications,
} from '../src/modules/notifications/notifications.service.js';
import {
  book,
  createBranch,
  createClinic,
  createPatient,
  createSession,
  createStaff,
  ctx,
  db,
} from './support.js';

afterAll(() => db.$disconnect());

const cancel = (api: Awaited<ReturnType<typeof createStaff>>['api'], sessionId: string) =>
  api.post(`/sessions/${sessionId}/cancel`).send({ reason: 'Family emergency' });

describe('cancelling a session', () => {
  it('cancels every appointment and queues exactly one email per patient', async () => {
    const [{ session, doctor, desk, branch }, a, b, walkIn] = await Promise.all([
      createClinic(),
      createPatient(),
      createPatient(),
      createPatient({ login: false }),
    ]);
    await createSession(doctor.doctorId, branch.id, {
      startsAt: dhakaTime(dhakaDay(new Date(Date.now() + 3 * DAY_MS))),
    });
    await Promise.all([
      book(a.api, session.id),
      book(b.api, session.id),
      book(desk.api, session.id, undefined, { patientId: walkIn.patientId }),
    ]);

    const results = await Promise.all([
      cancel(doctor.api, session.id),
      cancel(desk.api, session.id),
    ]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);

    const active = { sessionId: session.id, status: { not: 'CANCELLED' as const } };
    expect(await db.appointment.count({ where: active })).toBe(0);
    const emails = await db.notification.findMany({
      where: { sessionId: session.id, type: 'SESSION_CANCELLED' },
    });
    expect(emails.map(({ patientId }) => patientId).sort()).toEqual(
      [a.patientId, b.patientId, walkIn.patientId].sort(),
    );
    expect(emails.map(({ status }) => status).sort()).toEqual(['NO_EMAIL', 'PENDING', 'PENDING']);
    expect(emails[0]!.body).toContain('Other dates for this doctor');
    expect(emails[0]!.body).not.toContain('Cardiology');
  });

  it('never leaves a live appointment behind when patients book at the same moment', async () => {
    const [{ session, doctor }, patients] = await Promise.all([
      createClinic({ capacity: 20 }),
      Promise.all(Array.from({ length: 12 }, () => createPatient())),
    ]);
    const bookings = patients.map(({ api }) => book(api, session.id));
    const [cancelled, ...booked] = await Promise.all([cancel(doctor.api, session.id), ...bookings]);
    expect(cancelled.status).toBe(200);

    const live = { sessionId: session.id, status: { not: 'CANCELLED' as const } };
    expect(await db.appointment.count({ where: live })).toBe(0);
    const successes = booked.filter((res) => res.status === 201).length;
    const told = { sessionId: session.id, type: 'SESSION_CANCELLED' };
    expect(await db.notification.count({ where: told })).toBe(successes);
  });

  it('is not possible while a patient is with the doctor, or for another doctor', async () => {
    const [{ session, doctor, desk }, patient, stranger] = await Promise.all([
      createClinic(),
      createPatient(),
      createStaff('DOCTOR'),
    ]);
    expect((await cancel(stranger.api, session.id)).status).toBe(403);
    const { id } = (await book(patient.api, session.id)).body;
    await desk.api.post(`/appointments/${id}/check-in`).expect(204);
    await doctor.api.post(`/sessions/${session.id}/call-next`).send({ currentAppointmentId: null });
    expect((await cancel(doctor.api, session.id)).body.error.code).toBe('PATIENT_INSIDE');
  });
});

describe('delays', () => {
  it('raises the estimate and emails those waiting, until the next patient is called', async () => {
    const [{ session, doctor, desk }, patient] = await Promise.all([
      createClinic(),
      createPatient(),
    ]);
    const { id } = (await book(patient.api, session.id)).body;
    await doctor.api
      .post(`/sessions/${session.id}/delay`)
      .send({ delayMinutes: 25, reason: 'Ward round' })
      .expect(204);
    const live = async () => (await patient.api.get(`/appointments/${id}/live`)).body;
    expect(await live()).toMatchObject({ delayMinutes: 25, estimatedMinutes: 25 });
    const where = { sessionId: session.id, type: 'SESSION_DELAYED' };
    expect(await db.notification.count({ where })).toBe(1);

    await desk.api.post(`/appointments/${id}/check-in`).expect(204);
    await doctor.api.post(`/sessions/${session.id}/call-next`).send({ currentAppointmentId: null });
    expect(await live()).toMatchObject({ delayMinutes: 0 });
  });
});

describe('phone list', () => {
  it('shows unreachable patients to their own branch until someone phones them', async () => {
    const [{ session, doctor, desk }, other, walkIn] = await Promise.all([
      createClinic(),
      createClinic(),
      createPatient({ login: false }),
    ]);
    await book(desk.api, session.id, undefined, { patientId: walkIn.patientId });
    await cancel(doctor.api, session.id);

    const list = (await desk.api.get('/notifications/to-phone')).body;
    expect(list).toHaveLength(1);
    expect(list[0].patient.phone).toBe(walkIn.phone);
    expect((await other.desk.api.get('/notifications/to-phone')).body).toEqual([]);
    expect((await other.desk.api.post(`/notifications/${list[0].id}/phoned`)).status).toBe(409);

    await desk.api.post(`/notifications/${list[0].id}/phoned`).expect(204);
    expect((await desk.api.get('/notifications/to-phone')).body).toEqual([]);
  });
});

describe('turn is near', () => {
  it('tells each patient once, when at most two are ahead', async () => {
    const { session, doctor, desk } = await createClinic();
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const { id } = (await book((await createPatient()).api, session.id)).body;
      await desk.api.post(`/appointments/${id}/check-in`).expect(204);
      ids.push(id);
    }
    const where = { sessionId: session.id, type: 'TURN_NEAR' };
    const callNext = (currentAppointmentId: string | null) =>
      doctor.api.post(`/sessions/${session.id}/call-next`).send({ currentAppointmentId });

    expect(await db.notification.count({ where })).toBe(0);
    await callNext(null);
    expect(await db.notification.count({ where })).toBe(3);
    await callNext(ids[0]!);
    expect(await db.notification.count({ where })).toBe(4);
  });
});

describe('reminders', () => {
  it('goes out once on the day, only to those who booked earlier', async () => {
    const [{ doctor, branch }, early, late] = await Promise.all([
      createClinic(),
      createPatient(),
      createPatient(),
    ]);
    const day = dhakaDay(new Date(Date.now() + 2 * DAY_MS));
    const session = await createSession(doctor.doctorId, branch.id, {
      startsAt: dhakaTime(day, 10),
      endsAt: dhakaTime(day, 12),
    });
    await book(early.api, session.id);
    const { id } = (await book(late.api, session.id)).body;
    await db.appointment.update({ where: { id }, data: { createdAt: dhakaTime(day, 6) } });

    const where = { sessionId: session.id, type: 'APPOINTMENT_REMINDER' };
    await queueReminders(ctx, dhakaTime(day, 6, 30));
    expect(await db.notification.count({ where })).toBe(0);
    await queueReminders(ctx, dhakaTime(day, 8));
    await queueReminders(ctx, dhakaTime(day, 8, 1));
    const sent = await db.notification.findMany({ where });
    expect(sent.map(({ patientId }) => patientId)).toEqual([early.patientId]);
  });
});

describe('sending', () => {
  async function queueOne() {
    const [patient, branch] = await Promise.all([createPatient(), createBranch()]);
    const dedupeKey = randomUUID();
    await queueNotifications(db, [
      {
        patient: { id: patient.patientId, email: patient.email },
        type: 'BOOKING_CONFIRMED',
        branchId: branch.id,
        dedupeKey,
        subject: 'Test',
        body: 'Test',
      },
    ]);
    const read = () => db.notification.findUniqueOrThrow({ where: { dedupeKey } });
    const makeDue = () =>
      db.notification.update({ where: { dedupeKey }, data: { sendAfter: new Date(0) } });
    return { patient, read, makeDue };
  }

  it('sends each email once, even when two servers send together', async () => {
    const { patient, read } = await queueOne();
    const received: string[] = [];
    const recording: AppContext = {
      ...ctx,
      mailer: async ({ to }) => {
        received.push(to);
      },
    };
    await Promise.all([sendDueNotifications(recording), sendDueNotifications(recording)]);
    expect(received.filter((to) => to === patient.email)).toHaveLength(1);
    expect((await read()).status).toBe('SENT');
  });

  it('waits before trying again, then gives up and shows as failed', async () => {
    const { patient, read, makeDue } = await queueOne();
    const failing: AppContext = {
      ...ctx,
      mailer: async ({ to }) => {
        if (to === patient.email) throw new Error('Service is down');
      },
    };
    await sendDueNotifications(failing);
    const first = await read();
    expect(first).toMatchObject({ status: 'PENDING', attempts: 1, lastError: 'Service is down' });
    expect(first.sendAfter.getTime()).toBeGreaterThan(Date.now() + 30_000);

    for (let i = 1; i < MAX_ATTEMPTS; i++) {
      await makeDue();
      await sendDueNotifications(failing);
    }
    expect(await read()).toMatchObject({ status: 'FAILED', attempts: MAX_ATTEMPTS });
  });
});
