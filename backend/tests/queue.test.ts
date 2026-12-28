import type { AddressInfo } from 'node:net';
import { createServer } from 'node:http';
import { io } from 'socket.io-client';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { Prisma, type AppointmentStatus } from '../src/generated/prisma/client.js';
import { sessionRoom, startRealtime } from '../src/lib/realtime.js';
import { averageMinutes, placeInQueue, rejoinPosition } from '../src/modules/queue/queue.rules.js';
import { closeForgottenSessions } from '../src/modules/sessions/session-changes.service.js';
import { app, book, createClinic, createPatient, ctx, db, env, type Api } from './support.js';

afterAll(() => db.$disconnect());

const NOW = new Date('2027-01-05T10:00:00Z');
const entry = (serialNo: number, status: AppointmentStatus, minutes?: number) => ({
  id: String(serialNo),
  serialNo,
  queuePosition: new Prisma.Decimal(serialNo),
  status,
  calledAt: minutes ? new Date(NOW.getTime() - minutes * 60_000) : null,
  finishedAt: minutes ? NOW : null,
});

describe('queue rules', () => {
  const session = { startsAt: new Date('2027-01-05T09:00:00Z'), slotMinutes: 10, delayMinutes: 0 };

  it('uses the slot length until three visits are done, then the real average', () => {
    const two = [entry(1, 'COMPLETED', 6), entry(2, 'COMPLETED', 12), entry(3, 'SKIPPED', 40)];
    expect(averageMinutes(session, two)).toBe(10);
    expect(averageMinutes(session, [...two, entry(4, 'COMPLETED', 9)])).toBe(9);
  });

  it('estimates from the people ahead and the announced delay', () => {
    const queue = [
      entry(4, 'IN_CONSULTATION'),
      entry(5, 'CHECKED_IN'),
      entry(6, 'BOOKED'),
      entry(7, 'BOOKED'),
      entry(8, 'CANCELLED'),
    ];
    const place = placeInQueue({ ...session, delayMinutes: 4 }, queue, '7', NOW);
    expect(place).toEqual({ peopleAhead: 2, estimatedMinutes: 24 });
    expect(placeInQueue(session, queue, '8', NOW)).toBeNull();
  });

  it('adds the time until the session starts', () => {
    const later = { ...session, startsAt: new Date('2027-01-05T10:30:00Z') };
    expect(placeInQueue(later, [entry(1, 'BOOKED')], '1', NOW)?.estimatedMinutes).toBe(30);
  });

  it('puts a returning patient after the next two who are waiting', () => {
    const waiting = [entry(5, 'CHECKED_IN'), entry(6, 'CHECKED_IN'), entry(8, 'CHECKED_IN')];
    expect(rejoinPosition(waiting)).toBe(7);
    expect(rejoinPosition(waiting.slice(0, 1))).toBe(5.5);
    expect(rejoinPosition([])).toBeNull();
  });
});

describe('running a queue', () => {
  /** Books and checks in the given number of patients. */
  async function startQueue(count: number) {
    const clinic = await createClinic();
    const patients: (Awaited<ReturnType<typeof createPatient>> & { appointmentId: string })[] = [];
    for (let i = 0; i < count; i++) {
      const patient = await createPatient();
      const { id } = (await book(patient.api, clinic.session.id)).body;
      await clinic.desk.api.post(`/appointments/${id}/check-in`).expect(204);
      patients.push({ ...patient, appointmentId: id as string });
    }
    const callNext = (api: Api, currentAppointmentId: string | null) =>
      api.post(`/sessions/${clinic.session.id}/call-next`).send({ currentAppointmentId });
    const live = async (index: number) =>
      (await patients[index]!.api.get(`/appointments/${patients[index]!.appointmentId}/live`)).body;
    return { ...clinic, patients, callNext, live };
  }

  it('moves every patient forward when the next one is called', async () => {
    const { doctor, patients, callNext, live } = await startQueue(3);
    expect(await live(2)).toMatchObject({ peopleAhead: 2, nowServing: null });
    expect((await callNext(doctor.api, null)).body.calledSerial).toBe(1);
    expect((await callNext(doctor.api, patients[0]!.appointmentId)).body.calledSerial).toBe(2);
    expect(await live(0)).toMatchObject({ status: 'COMPLETED', peopleAhead: null });
    expect(await live(2)).toMatchObject({ peopleAhead: 0, nowServing: 2 });
  });

  it('calls one patient when the doctor and the desk press the button together', async () => {
    const { doctor, desk, session, callNext } = await startQueue(3);
    const results = await Promise.all([callNext(doctor.api, null), callNext(desk.api, null)]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
    const inside = { sessionId: session.id, status: 'IN_CONSULTATION' as const };
    expect(await db.appointment.count({ where: inside })).toBe(1);
  });

  it('brings a skipped patient back after the next two', async () => {
    const { doctor, desk, patients, callNext } = await startQueue(4);
    const id = (index: number) => patients[index]!.appointmentId;
    await callNext(doctor.api, null);
    await doctor.api.post(`/appointments/${id(0)}/skip`).expect(204);
    await desk.api.post(`/appointments/${id(0)}/rejoin`).expect(204);

    const order = [];
    let current: string | null = null;
    for (let i = 0; i < 4; i++) {
      const { calledSerial } = (await callNext(doctor.api, current)).body;
      order.push(calledSerial);
      current = id(calledSerial - 1);
    }
    expect(order).toEqual([2, 3, 1, 4]);
  });

  it('refuses to finish while patients are waiting, then marks absentees', async () => {
    const { doctor, session, patients, callNext } = await startQueue(1);
    const absent = await createPatient();
    const { id } = (await book(absent.api, session.id)).body;
    const finish = () => doctor.api.post(`/sessions/${session.id}/finish`);

    expect((await finish()).body.error.code).toBe('NOT_STARTED');
    await callNext(doctor.api, null);
    await finish().expect(204);
    const statuses = await db.appointment.findMany({
      where: { id: { in: [id, patients[0]!.appointmentId] } },
      orderBy: { serialNo: 'asc' },
      select: { status: true },
    });
    expect(statuses).toEqual([{ status: 'COMPLETED' }, { status: 'NO_SHOW' }]);
  });

  it('keeps calling patients when the doctor runs past the planned end', async () => {
    const { doctor, session, callNext } = await startQueue(1);
    const endsAt = new Date(Date.now() - 1000);
    await db.session.update({
      where: { id: session.id },
      data: { endsAt, startsAt: new Date(endsAt.getTime() - 1000) },
    });
    expect((await book((await createPatient()).api, session.id)).status).toBe(409);
    expect((await callNext(doctor.api, null)).body.calledSerial).toBe(1);
  });

  it('closes a session that nobody finished', async () => {
    const { session, patients } = await startQueue(1);
    const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
    await db.session.update({
      where: { id: session.id },
      data: { startsAt: hoursAgo(6), endsAt: hoursAgo(4) },
    });
    await closeForgottenSessions(ctx);
    const closed = await db.session.findUniqueOrThrow({
      where: { id: session.id },
      include: { appointments: true },
    });
    expect(closed.status).toBe('COMPLETED');
    expect(closed.appointments[0]).toMatchObject({
      id: patients[0]!.appointmentId,
      status: 'NO_SHOW',
    });
  });

  it('gives the queue to its own staff only, and medical notes to the doctor only', async () => {
    const [{ session, doctor, desk, patients }, other] = await Promise.all([
      startQueue(1),
      createClinic(),
    ]);
    const path = `/sessions/${session.id}/queue`;
    expect((await other.desk.api.get(path)).status).toBe(404);
    expect((await other.doctor.api.get(path)).status).toBe(404);
    expect((await patients[0]!.api.get(path)).status).toBe(404);
    expect((await desk.api.get(path)).body.appointments[0].patient).not.toHaveProperty('notes');
    expect((await doctor.api.get(path)).body.appointments[0].patient).toHaveProperty('notes');
    expect(
      (
        await other.doctor.api
          .post(`/sessions/${session.id}/call-next`)
          .send({ currentAppointmentId: null })
      ).status,
    ).toBe(403);
  });

  it('shows serials but no names on the waiting-room screen', async () => {
    const { session } = await startQueue(2);
    const res = await request(app).get(`/api/sessions/${session.id}/display`).expect(200);
    expect(res.body.waiting).toEqual([1, 2]);
    expect(res.text).not.toContain('Test Patient');
  });
});

describe('live updates', () => {
  it('tells a watching screen about a change, without any details', async () => {
    const liveCtx = { ...ctx };
    const server = createServer(createApp(liveCtx));
    liveCtx.realtime = startRealtime(server, db, env);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const url = `http://localhost:${(server.address() as AddressInfo).port}`;
    const { session } = await createClinic();
    const screen = io(url, { transports: ['websocket'] });
    try {
      await new Promise<void>((resolve) => screen.on('connect', resolve));
      const received = new Promise<unknown[]>((resolve) => {
        screen.on('changed', (...details: unknown[]) => resolve(details));
      });
      screen.emit('watch', [session.id]);
      const retry = setInterval(() => liveCtx.realtime.changed(sessionRoom(session.id)), 50);
      expect(await received).toEqual([]);
      clearInterval(retry);

      const rejected = io(url, { transports: ['websocket'], auth: { token: 'made up' } });
      const error = await new Promise<Error>((resolve) => rejected.on('connect_error', resolve));
      expect(error.message).toBe('SIGN_IN_REQUIRED');
      rejected.close();
    } finally {
      screen.close();
      server.close();
    }
  });
});
