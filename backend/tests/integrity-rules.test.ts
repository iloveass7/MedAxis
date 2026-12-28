import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AppointmentStatus, SessionStatus } from '../src/generated/prisma/client.js';
import { assertUtc } from '../src/lib/prisma.js';
import { createTestDatabase } from './test-database.js';

// These write straight to the database, to prove it protects itself when the API has a bug.

const db = createTestDatabase();
afterAll(() => db.$disconnect());

const createUser = () =>
  db.user.create({
    data: { email: `${randomUUID()}@example.test`, passwordHash: 'x', role: 'ADMIN' },
  });

const createPatient = () =>
  db.patient.create({
    data: {
      patientCode: randomUUID(),
      name: 'Test Patient',
      phone: '01700000000',
      dateOfBirth: new Date('1990-01-01'),
    },
  });

const createBranch = () =>
  db.branch.create({ data: { name: randomUUID(), latitude: 23.7, longitude: 90.4 } });

async function createDoctor() {
  const user = await createUser();
  return db.doctor.create({
    data: {
      bmdcNumber: randomUUID(),
      specialty: 'Cardiology',
      feePaisa: 120000,
      staff: { create: { userId: user.id, name: 'Dr. Test' } },
    },
  });
}

let branchId: string;
beforeAll(async () => {
  branchId = (await createBranch()).id;
});

function createSession(
  doctorId: string,
  from = '10:00',
  to = '12:00',
  status: SessionStatus = 'SCHEDULED',
) {
  return db.session.create({
    data: {
      doctorId,
      branchId,
      startsAt: new Date(`2027-01-05T${from}:00Z`),
      endsAt: new Date(`2027-01-05T${to}:00Z`),
      slotMinutes: 10,
      capacity: 10,
      status,
    },
  });
}

function book(
  sessionId: string,
  patientId: string,
  serialNo: number,
  status: AppointmentStatus = 'BOOKED',
) {
  return db.appointment.create({
    data: {
      sessionId,
      patientId,
      serialNo,
      queuePosition: serialNo,
      status,
      idempotencyKey: randomUUID(),
    },
  });
}

describe('times', () => {
  it('are saved as the exact moment, whatever zone the database server uses', async () => {
    await assertUtc(db);
    const session = await createSession((await createDoctor()).id);
    const [row] = await db.$queryRaw<{ seconds: number }[]>`
      SELECT extract(epoch FROM starts_at)::float8 AS seconds
      FROM sessions WHERE id = ${session.id}::uuid`;
    expect(row!.seconds * 1000).toBe(session.startsAt.getTime());
  });
});

describe('appointments', () => {
  it('allows one active patient per serial', async () => {
    const session = await createSession((await createDoctor()).id);
    const [a, b] = await Promise.all([createPatient(), createPatient()]);
    await book(session.id, a.id, 1);
    await expect(book(session.id, b.id, 1)).rejects.toThrow();
  });

  it('allows one active booking per patient in a session', async () => {
    const session = await createSession((await createDoctor()).id);
    const patient = await createPatient();
    await book(session.id, patient.id, 1);
    await expect(book(session.id, patient.id, 2)).rejects.toThrow();
  });

  it('frees the serial and the patient after a cancellation', async () => {
    const session = await createSession((await createDoctor()).id);
    const patient = await createPatient();
    await book(session.id, patient.id, 1, 'CANCELLED');
    await expect(book(session.id, patient.id, 1)).resolves.toBeDefined();
  });

  it('rejects a serial below 1', async () => {
    const session = await createSession((await createDoctor()).id);
    await expect(book(session.id, (await createPatient()).id, 0)).rejects.toThrow();
  });
});

describe('sessions', () => {
  it('stops a doctor from having two sessions at the same time', async () => {
    const doctor = await createDoctor();
    await createSession(doctor.id, '10:00', '12:00');
    await expect(createSession(doctor.id, '11:00', '13:00')).rejects.toThrow();
  });

  it('allows sessions that touch, and ones that replace a cancelled session', async () => {
    const doctor = await createDoctor();
    await createSession(doctor.id, '10:00', '12:00', 'CANCELLED');
    await createSession(doctor.id, '10:00', '12:00');
    await expect(createSession(doctor.id, '12:00', '13:00')).resolves.toBeDefined();
  });

  it('rejects a session that ends before it starts', async () => {
    const doctor = await createDoctor();
    await expect(createSession(doctor.id, '12:00', '10:00')).rejects.toThrow();
  });
});

describe('lab results', () => {
  async function createResult() {
    const [enteredBy, approver, patient] = await Promise.all([
      createUser(),
      createUser(),
      createPatient(),
    ]);
    const order = await db.labOrder.create({
      data: {
        patientId: patient.id,
        branchId,
        createdBy: enteredBy.id,
        idempotencyKey: randomUUID(),
        items: {
          create: { test: { create: { name: randomUUID(), pricePaisa: 50000 } } },
        },
      },
      include: { items: true },
    });
    const itemId = order.items[0]!.id;
    const result = await db.labResult.create({
      data: { itemId, version: 1, values: { hb: 13.5 }, fields: [], enteredBy: enteredBy.id },
    });
    return { result, enteredBy, approver };
  }

  const approve = (id: string, approvedBy: string) =>
    db.labResult.update({ where: { id }, data: { approvedBy, approvedAt: new Date() } });

  it('stops the person who entered a result from approving it', async () => {
    const { result, enteredBy, approver } = await createResult();
    await expect(approve(result.id, enteredBy.id)).rejects.toThrow();
    await expect(approve(result.id, approver.id)).resolves.toBeDefined();
  });

  it('never changes entered values, before or after approval', async () => {
    const { result, approver } = await createResult();
    const change = () =>
      db.labResult.update({ where: { id: result.id }, data: { values: { hb: 9 } } });
    await expect(change()).rejects.toThrow();
    await approve(result.id, approver.id);
    await expect(change()).rejects.toThrow();
    await expect(
      db.labResult.update({ where: { id: result.id }, data: { approvedBy: null } }),
    ).rejects.toThrow();
    await expect(db.labResult.delete({ where: { id: result.id } })).rejects.toThrow();
  });
});

describe('append-only records', () => {
  it('refuses to change or delete an audit entry', async () => {
    const { id } = await db.auditLog.create({
      data: { action: 'TEST', entity: 'TEST', entityId: randomUUID() },
    });
    await expect(
      db.auditLog.update({ where: { id }, data: { action: 'EDITED' } }),
    ).rejects.toThrow();
    await expect(db.auditLog.delete({ where: { id } })).rejects.toThrow();
  });

  it('refuses to change or delete a payment, or to record one that is not positive', async () => {
    const [user, patient] = await Promise.all([createUser(), createPatient()]);
    const invoice = await db.invoice.create({
      data: { number: randomUUID(), patientId: patient.id, branchId },
    });
    const pay = (amountPaisa: number) =>
      db.payment.create({
        data: {
          invoiceId: invoice.id,
          type: 'PAYMENT',
          amountPaisa,
          idempotencyKey: randomUUID(),
          recordedBy: user.id,
        },
      });
    const { id } = await pay(50000);
    await expect(pay(0)).rejects.toThrow();
    await expect(db.payment.update({ where: { id }, data: { amountPaisa: 1 } })).rejects.toThrow();
    await expect(db.payment.delete({ where: { id } })).rejects.toThrow();
  });
});
