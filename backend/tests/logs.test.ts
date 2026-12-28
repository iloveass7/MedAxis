import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { dhakaDay } from '../src/lib/dhaka-time.js';
import { book, createClinic, createPatient, createStaff, db, type Api } from './support.js';

afterAll(() => db.$disconnect());

interface Item {
  action: string;
  record: string | null;
  reason: string | null;
  actor: { name: string; role: string } | null;
}
const read = async (api: Api, query = '') =>
  (await api.get(`/logs?pageSize=100${query}`).expect(200)).body as {
    department: string;
    total: number;
    items: Item[];
  };
const actionsOf = ({ items }: { items: Item[] }) => new Set(items.map(({ action }) => action));

/** A morning in one branch that touches every department. */
async function createMorning() {
  const clinic = await createClinic();
  const branchId = clinic.branch.id;
  const [technician, pathologist, finance, patient] = await Promise.all([
    createStaff('LAB_TECHNICIAN', { branchId }),
    createStaff('PATHOLOGIST', { branchId }),
    createStaff('FINANCE', { branchId }),
    createPatient(),
  ]);
  const { id } = (await book(patient.api, clinic.session.id)).body;
  await clinic.desk.api.post(`/appointments/${id}/check-in`).expect(204);
  await clinic.doctor.api
    .post(`/sessions/${clinic.session.id}/call-next`)
    .send({ currentAppointmentId: null })
    .expect(200);

  const { invoiceId } = await db.invoiceItem.findFirstOrThrow({ where: { appointmentId: id } });
  await clinic.desk.api
    .post(`/billing/invoices/${invoiceId}/payments`)
    .set('Idempotency-Key', randomUUID())
    .send({ amountPaisa: 50_000 })
    .expect(201);

  const test = await db.labTest.create({
    data: {
      name: `Glucose ${randomUUID()}`,
      pricePaisa: 20_000,
      fields: [{ key: 'glucose', label: 'Glucose', unit: 'mmol/L', min: 3.9, max: 5.5 }],
    },
  });
  const order = await clinic.desk.api
    .post('/lab/orders')
    .set('Idempotency-Key', randomUUID())
    .send({ patientId: patient.patientId, testIds: [test.id] })
    .expect(201);
  const itemId = order.body.items[0].id;
  const act = (api: Api, action: string, version: number, body = {}) =>
    api
      .post(`/lab/items/${itemId}/${action}`)
      .send({ version, ...body })
      .expect(204);
  await act(technician.api, 'collect', 1);
  await act(technician.api, 'start', 2);
  await act(technician.api, 'result', 3, { values: { glucose: 5 } });
  await act(pathologist.api, 'approve', 4);
  await patient.api.post(`/lab/reports/${itemId}/open`).expect(200);
  return { ...clinic, technician, pathologist, finance, patient, test, itemId };
}

describe('department logs', () => {
  it('show each department its own work, with records people recognise', async () => {
    const day = await createMorning();

    const reception = await read(day.desk.api);
    expect(reception.department).toBe('Reception');
    expect(actionsOf(reception)).toEqual(
      new Set([
        'APPOINTMENT_BOOKED',
        'PATIENT_CHECKED_IN',
        'PATIENT_CALLED',
        'PAYMENT_RECORDED',
        'LAB_ORDER_CREATED',
      ]),
    );
    const called = reception.items.find(({ action }) => action === 'PATIENT_CALLED')!;
    expect(called).toMatchObject({
      record: 'Serial #01, Test DOCTOR',
      actor: { name: 'Test DOCTOR', role: 'DOCTOR' },
    });

    const finance = await read(day.finance.api);
    expect(actionsOf(finance)).toEqual(new Set(['PAYMENT_RECORDED']));
    expect(finance.items[0]!.record).toMatch(/^INV-\d+$/);

    const lab = await read(day.technician.api);
    expect(lab.items.map(({ action }) => action)).toEqual([
      'REPORT_VIEWED',
      'LAB_APPROVE',
      'LAB_ENTER_RESULT',
      'LAB_START',
      'LAB_COLLECT',
      'LAB_ORDER_CREATED',
    ]);
    expect(lab.items[1]!.record).toMatch(/^Glucose .*, PT-\d+$/);
  });

  it('never name the patient or show results to the laboratory', async () => {
    const day = await createMorning();
    const res = await day.pathologist.api.get('/logs').expect(200);
    expect(res.text).not.toContain('Test Patient');
    expect(res.text).not.toContain(day.patient.phone);
    expect(res.body.items[0].actor).toEqual({ name: 'Patient', role: 'PATIENT' });
    expect(res.body.items[0]).not.toHaveProperty('after');
  });

  it('stay within the branch, or within a doctor’s own sessions', async () => {
    const [day, other] = await Promise.all([createMorning(), createClinic()]);
    expect((await read(other.desk.api)).total).toBe(0);
    expect((await read(other.doctor.api)).total).toBe(0);
    const doctor = await read(day.doctor.api);
    expect(actionsOf(doctor)).toEqual(
      new Set(['APPOINTMENT_BOOKED', 'PATIENT_CHECKED_IN', 'PATIENT_CALLED']),
    );
  });

  it('can be filtered by action, person and day, but not to another department', async () => {
    const day = await createMorning();
    expect(actionsOf(await read(day.desk.api, '&action=PATIENT_CALLED'))).toEqual(
      new Set(['PATIENT_CALLED']),
    );
    expect((await read(day.finance.api, '&action=LAB_APPROVE')).total).toBe(0);
    const mine = await read(day.desk.api, '&person=test%20recep');
    expect(new Set(mine.items.map(({ actor }) => actor?.role))).toEqual(new Set(['RECEPTIONIST']));
    expect((await read(day.desk.api, `&date=${dhakaDay(new Date())}`)).total).toBe(5);
    expect((await read(day.desk.api, '&date=2020-01-01')).total).toBe(0);
  });
});

describe('a doctor reading reports', () => {
  it('may open those of a patient in their care, without delivering them', async () => {
    const [day, stranger] = await Promise.all([createMorning(), createClinic()]);
    const list = `/lab/patients/${day.patient.patientId}/reports`;
    expect((await day.doctor.api.get(list)).body).toHaveLength(1);
    const report = await day.doctor.api.post(`/lab/reports/${day.itemId}/open`).expect(200);
    expect(report.body.rows[0].value).toBe(5);
    expect((await stranger.doctor.api.get(list)).status).toBe(404);
    expect((await stranger.doctor.api.post(`/lab/reports/${day.itemId}/open`)).status).toBe(404);

    // Booking alone does not open a patient's records.
    await book(day.patient.api, stranger.session.id);
    expect((await stranger.doctor.api.get(list)).status).toBe(404);
  });
});

describe('the test catalogue', () => {
  it('changes future orders and leaves earlier reports as they were', async () => {
    const [day, admin] = await Promise.all([createMorning(), createStaff('ADMIN')]);
    const changed = {
      name: day.test.name,
      pricePaisa: 35_000,
      isActive: false,
      fields: [{ key: 'sugar', label: 'Sugar', unit: 'mg/dL', min: 70, max: 99 }],
    };
    await admin.api.put(`/lab/catalogue/${day.test.id}`).send(changed).expect(200);

    const report = await day.patient.api.post(`/lab/reports/${day.itemId}/open`).expect(200);
    expect(report.body.rows).toEqual([
      expect.objectContaining({ label: 'Glucose', unit: 'mmol/L', value: 5, flag: 'NORMAL' }),
    ]);
    const orderAgain = await day.desk.api
      .post('/lab/orders')
      .set('Idempotency-Key', randomUUID())
      .send({ patientId: day.patient.patientId, testIds: [day.test.id] });
    expect(orderAgain.body.error.code).toBe('UNKNOWN_TEST');
  });

  it('refuses ranges and names that make no sense', async () => {
    const admin = await createStaff('ADMIN');
    const field = { key: 'x', label: 'X', unit: '', min: 5, max: 1 };
    const send = (fields: object[]) =>
      admin.api
        .post('/lab/catalogue')
        .send({ name: randomUUID(), pricePaisa: 100, isActive: true, fields });
    expect((await send([field])).status).toBe(400);
    expect((await send([])).status).toBe(400);
    const good = { ...field, max: null };
    expect((await send([good, good])).status).toBe(400);
    expect((await send([good])).status).toBe(201);
  });
});
