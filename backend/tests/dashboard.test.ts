import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { dhakaDay } from '../src/lib/dhaka-time.js';
import { app, book, createClinic, createPatient, createStaff, db } from './support.js';

afterAll(() => db.$disconnect());

/** One patient seen, one who did not come, and one still waiting. */
async function createBusyDay() {
  const clinic = await createClinic();
  const { desk, doctor, session } = clinic;
  const patients = [await createPatient(), await createPatient(), await createPatient()] as const;
  const ids: string[] = [];
  for (const { api } of patients) ids.push((await book(api, session.id)).body.id);
  const [seen, absent, waiting] = ids as [string, string, string];
  await desk.api.post(`/appointments/${seen}/check-in`).expect(204);
  await desk.api.post(`/appointments/${absent}/no-show`).expect(204);
  const callNext = (currentAppointmentId: string | null) =>
    doctor.api.post(`/sessions/${session.id}/call-next`).send({ currentAppointmentId }).expect(200);
  await callNext(null);
  await callNext(seen);
  await desk.api.post(`/appointments/${waiting}/check-in`).expect(204);
  return { ...clinic, patients, seen, absent, waiting };
}

describe('reviews', () => {
  it('accepts one review from the patient of a completed visit', async () => {
    const { patients, seen, waiting, doctor } = await createBusyDay();
    const [author, , other] = patients;
    const review = { rating: 4, comment: 'Kind and clear' };
    expect((await other.api.post(`/appointments/${seen}/review`).send(review)).status).toBe(404);
    expect((await other.api.post(`/appointments/${waiting}/review`).send(review)).status).toBe(409);
    expect(
      (await author.api.post(`/appointments/${seen}/review`).send({ ...review, rating: 6 })).status,
    ).toBe(400);

    const twice = await Promise.all([
      author.api.post(`/appointments/${seen}/review`).send(review),
      author.api.post(`/appointments/${seen}/review`).send(review),
    ]);
    expect(twice.map((res) => res.status).sort()).toEqual([201, 409]);

    const list = await request(app).get(`/api/doctors/${doctor.doctorId}/reviews`).expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject(review);
    expect(list.text).not.toContain('Test Patient');

    const doctors = await request(app).get('/api/doctors').expect(200);
    const found = doctors.body.find(({ id }: { id: string }) => id === doctor.doctorId);
    expect(found.rating).toEqual({ average: 4, count: 1 });
  });
});

describe('dashboard', () => {
  it('counts one branch without mixing in others', async () => {
    const [day, , admin] = await Promise.all([
      createBusyDay(),
      createBusyDay(),
      createStaff('ADMIN'),
    ]);
    const { invoiceId } = await db.invoiceItem.findFirstOrThrow({
      where: { appointmentId: day.seen },
    });
    await day.desk.api
      .post(`/billing/invoices/${invoiceId}/payments`)
      .set('Idempotency-Key', crypto.randomUUID())
      .send({ amountPaisa: 120_000 })
      .expect(201);

    const today = dhakaDay(new Date());
    const { body } = await admin.api
      .get(`/dashboard?from=${today}&to=${today}&branchId=${day.branch.id}`)
      .expect(200);
    expect(body.now).toEqual({ waiting: 1, expected: 0, seen: 1, sessions: 1 });
    expect(body.patients).toMatchObject({ seen: 1, returning: 0 });
    expect(body.days).toEqual([{ day: today, completed: 1, noShows: 1, collectedPaisa: 120_000 }]);
    expect(body.branches).toHaveLength(1);
    expect(body.branches[0]).toMatchObject({ completed: 1, noShows: 1, averageWaitMinutes: 0 });
    expect(body.doctors).toHaveLength(1);
    expect(body.doctors[0]).toMatchObject({ completed: 1, sessions: 1, cancelled: 0, delays: 0 });
  });

  it('includes days without visits, and refuses very long ranges', async () => {
    const admin = await createStaff('ADMIN');
    const week = await admin.api.get('/dashboard?from=2025-03-01&to=2025-03-07').expect(200);
    expect(week.body.days).toHaveLength(7);
    expect(week.body.days[0]).toMatchObject({ day: '2025-03-01', completed: 0 });
    expect((await admin.api.get('/dashboard?from=2025-01-01&to=2025-12-31')).status).toBe(400);
  });

  it('is for admins only', async () => {
    const today = dhakaDay(new Date());
    const [finance, doctor] = await Promise.all([createStaff('FINANCE'), createStaff('DOCTOR')]);
    for (const { api } of [finance, doctor]) {
      expect((await api.get(`/dashboard?from=${today}&to=${today}`)).status).toBe(403);
    }
  });
});
