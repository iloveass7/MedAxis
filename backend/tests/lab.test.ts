import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LabStage } from '../src/generated/prisma/client.js';
import { DAY_MS } from '../src/lib/dhaka-time.js';
import { flagOf, nextStage, type LabAction } from '../src/modules/lab/lab.rules.js';
import { queueReportReminders } from '../src/modules/lab/lab.service.js';
import { createBranch, createPatient, createStaff, ctx, db, type Api } from './support.js';

afterAll(() => db.$disconnect());

let testId: string;
beforeAll(async () => {
  const test = await db.labTest.create({
    data: {
      name: `HbA1c ${randomUUID()}`,
      pricePaisa: 90_000,
      fields: [{ key: 'hba1c', label: 'HbA1c', unit: '%', min: 4, max: 5.6 }],
    },
  });
  testId = test.id;
});

async function createLab() {
  const branchId = (await createBranch()).id;
  const [desk, technician, approver] = await Promise.all([
    createStaff('RECEPTIONIST', { branchId }),
    createStaff('LAB_TECHNICIAN', { branchId }),
    createStaff('PATHOLOGIST', { branchId }),
  ]);
  return { desk, technician, approver };
}
type Lab = Awaited<ReturnType<typeof createLab>>;

const order = (api: Api, patientId: string, key = randomUUID()) =>
  api
    .post('/lab/orders')
    .set('Idempotency-Key', key)
    .send({ patientId, testIds: [testId] });

const versionOf = async (id: string) =>
  (await db.labOrderItem.findUniqueOrThrow({ where: { id } })).version;

const act = async (api: Api, id: string, action: string, body = {}) =>
  api.post(`/lab/items/${id}/${action}`).send({ version: await versionOf(id), ...body });

/** Takes a new test to the approved stage. */
async function approvedTest({ desk, technician, approver }: Lab, patientId: string, hba1c = 6.1) {
  const id: string = (await order(desk.api, patientId)).body.items[0].id;
  await act(technician.api, id, 'collect');
  await act(technician.api, id, 'start');
  await act(technician.api, id, 'result', { values: { hba1c } });
  expect((await act(approver.api, id, 'approve')).status).toBe(204);
  return id;
}

describe('lab rules', () => {
  it('allows only the listed moves', () => {
    const allowed: [LabStage, LabAction, LabStage][] = [
      ['ORDERED', 'COLLECT', 'SAMPLE_COLLECTED'],
      ['SAMPLE_COLLECTED', 'START', 'PROCESSING'],
      ['PROCESSING', 'REJECT_SAMPLE', 'ORDERED'],
      ['PROCESSING', 'ENTER_RESULT', 'RESULT_ENTERED'],
      ['RESULT_ENTERED', 'RETURN', 'PROCESSING'],
      ['RESULT_ENTERED', 'APPROVE', 'APPROVED'],
      ['DELIVERED', 'CORRECT', 'PROCESSING'],
    ];
    for (const [from, action, to] of allowed) expect(nextStage(from, action)).toBe(to);
    expect(() => nextStage('PROCESSING', 'APPROVE')).toThrow();
    expect(() => nextStage('ORDERED', 'ENTER_RESULT')).toThrow();
    expect(() => nextStage('APPROVED', 'REJECT_SAMPLE')).toThrow();
  });

  it('marks values outside the normal range', () => {
    const field = { key: 'x', label: 'X', unit: '', min: 4, max: 5.6 };
    expect([3.9, 4, 5.6, 5.7].map((value) => flagOf(field, value))).toEqual([
      'LOW',
      'NORMAL',
      'NORMAL',
      'HIGH',
    ]);
    expect(flagOf({ ...field, max: null }, 999)).toBe('NORMAL');
  });
});

describe('from order to report', () => {
  it('releases a result to the patient only after approval', async () => {
    const [lab, patient] = await Promise.all([createLab(), createPatient()]);
    const id: string = (await order(lab.desk.api, patient.patientId)).body.items[0].id;
    const open = () => patient.api.post(`/lab/reports/${id}/open`);

    await act(lab.technician.api, id, 'collect');
    await act(lab.technician.api, id, 'start');
    await act(lab.technician.api, id, 'result', { values: { hba1c: 6.1 } });
    expect((await open()).status).toBe(409);
    const before = await patient.api.get('/lab/reports');
    expect(before.body[0]).toMatchObject({ stage: 'RESULT_ENTERED', isReady: false });
    expect(before.text).not.toContain('6.1');

    await act(lab.approver.api, id, 'approve');
    const report = await open();
    expect(report.body.rows[0]).toMatchObject({ value: 6.1, flag: 'HIGH' });
    expect(report.body.approvedBy).toBe('Test PATHOLOGIST');

    const item = await db.labOrderItem.findUniqueOrThrow({
      where: { id },
      include: { events: true },
    });
    expect(item.stage).toBe('DELIVERED');
    expect(item.events).toHaveLength(6);
    const views = { action: 'REPORT_VIEWED', entityId: id };
    expect(await db.auditLog.count({ where: views })).toBe(1);
  });

  it('tells the patient once, without saying what the report is about', async () => {
    const [lab, patient] = await Promise.all([createLab(), createPatient()]);
    await approvedTest(lab, patient.patientId);
    const emails = await db.notification.findMany({ where: { patientId: patient.patientId } });
    expect(emails).toHaveLength(1);
    expect(emails[0]!.type).toBe('REPORT_READY');
    expect(emails[0]!.subject + emails[0]!.body).not.toMatch(/hba1c|6\.1/i);
  });

  it('puts a patient without email on the phone list, and records a printed copy', async () => {
    const [lab, walkIn] = await Promise.all([createLab(), createPatient({ login: false })]);
    const id = await approvedTest(lab, walkIn.patientId);
    const list = (await lab.desk.api.get('/notifications/to-phone')).body;
    expect(list[0]).toMatchObject({ type: 'REPORT_READY', patient: { phone: walkIn.phone } });

    expect((await lab.desk.api.post(`/lab/reports/${id}/open`)).status).toBe(200);
    expect((await act(lab.desk.api, id, 'hand-over')).status).toBe(204);
    const item = await db.labOrderItem.findUniqueOrThrow({ where: { id } });
    expect(item).toMatchObject({ stage: 'DELIVERED', handedOverBy: lab.desk.userId });
  });

  it('collects a new sample after one is rejected', async () => {
    const [lab, patient] = await Promise.all([createLab(), createPatient()]);
    const id: string = (await order(lab.desk.api, patient.patientId)).body.items[0].id;
    await act(lab.technician.api, id, 'collect');
    await act(lab.technician.api, id, 'reject-sample', { reason: 'Clotted' });
    await act(lab.technician.api, id, 'collect');
    const samples = await db.sample.findMany({
      where: { itemId: id },
      orderBy: { barcode: 'asc' },
    });
    expect(samples.map(({ status }) => status)).toEqual(['REJECTED', 'COLLECTED']);
    expect(samples[0]!.barcode).not.toBe(samples[1]!.barcode);
  });

  it('hides a report while it is corrected, then keeps both versions', async () => {
    const [lab, patient] = await Promise.all([createLab(), createPatient()]);
    const id = await approvedTest(lab, patient.patientId, 9.9);
    const open = () => patient.api.post(`/lab/reports/${id}/open`);
    expect((await open()).body.rows[0].value).toBe(9.9);

    await act(lab.approver.api, id, 'correct', { reason: 'Samples were swapped' });
    expect((await open()).status).toBe(409);
    await act(lab.technician.api, id, 'result', { values: { hba1c: 5.1 } });
    await act(lab.approver.api, id, 'approve');
    expect((await open()).body).toMatchObject({
      version: 2,
      correctionReason: 'Samples were swapped',
      rows: [{ value: 5.1, flag: 'NORMAL' }],
    });
    expect(await db.labResult.count({ where: { itemId: id } })).toBe(2);
  });
});

describe('protection', () => {
  it('rejects the second of two people who save the same version', async () => {
    const [lab, patient] = await Promise.all([createLab(), createPatient()]);
    const id: string = (await order(lab.desk.api, patient.patientId)).body.items[0].id;
    await act(lab.technician.api, id, 'collect');
    await act(lab.technician.api, id, 'start');
    const version = await versionOf(id);
    const save = (hba1c: number) =>
      lab.technician.api.post(`/lab/items/${id}/result`).send({ version, values: { hba1c } });
    const results = await Promise.all([save(5), save(7)]);
    expect(results.map((res) => res.status).sort()).toEqual([204, 409]);
    expect(results.find((res) => res.status === 409)!.body.error.code).toBe('STALE_VERSION');
    expect(await db.labResult.count({ where: { itemId: id } })).toBe(1);
  });

  it('refuses a missing, unknown or negative value', async () => {
    const [lab, patient] = await Promise.all([createLab(), createPatient()]);
    const id: string = (await order(lab.desk.api, patient.patientId)).body.items[0].id;
    await act(lab.technician.api, id, 'collect');
    await act(lab.technician.api, id, 'start');
    for (const values of [{}, { hba1c: 5, extra: 1 }, { hba1c: -1 }]) {
      expect((await act(lab.technician.api, id, 'result', { values })).status).toBe(400);
    }
  });

  it('keeps each step for its own role and branch', async () => {
    const [lab, other, patient] = await Promise.all([createLab(), createLab(), createPatient()]);
    const id: string = (await order(lab.desk.api, patient.patientId)).body.items[0].id;
    expect((await act(lab.desk.api, id, 'collect')).status).toBe(403);
    expect((await act(other.technician.api, id, 'collect')).status).toBe(404);
    expect((await act(lab.technician.api, id, 'approve')).status).toBe(403);
    expect((await act(lab.approver.api, id, 'approve')).status).toBe(409);
    expect((await other.technician.api.get(`/lab/items/${id}`)).status).toBe(404);
  });

  it('hides a report from other patients and from other branches', async () => {
    const [lab, other, patient, stranger] = await Promise.all([
      createLab(),
      createLab(),
      createPatient(),
      createPatient(),
    ]);
    const id = await approvedTest(lab, patient.patientId);
    expect((await stranger.api.post(`/lab/reports/${id}/open`)).status).toBe(404);
    expect((await stranger.api.get('/lab/reports')).body).toEqual([]);
    expect((await other.desk.api.post(`/lab/reports/${id}/open`)).status).toBe(404);
    expect((await lab.technician.api.post(`/lab/reports/${id}/open`)).status).toBe(403);
  });

  it('does not show the patient’s name or phone to the laboratory', async () => {
    const [lab, patient] = await Promise.all([createLab(), createPatient()]);
    const id: string = (await order(lab.desk.api, patient.patientId)).body.items[0].id;
    for (const path of ['/lab/items', `/lab/items/${id}`]) {
      const res = await lab.technician.api.get(path).expect(200);
      expect(res.text).toContain('PT-');
      expect(res.text).not.toContain('Test Patient');
      expect(res.text).not.toContain(patient.phone);
    }
  });

  it('keeps finished tests out of the work list until they are asked for', async () => {
    const [lab, patient] = await Promise.all([createLab(), createPatient()]);
    const finished = await approvedTest(lab, patient.patientId);
    expect((await act(lab.desk.api, finished, 'hand-over')).status).toBe(204);
    const open: string = (await order(lab.desk.api, patient.patientId)).body.items[0].id;
    const listed = async (query = '') =>
      (await lab.technician.api.get(`/lab/items${query}`).expect(200)).body.items.map(
        (item: { id: string }) => item.id,
      );
    expect(await listed()).toEqual([open]);
    expect(await listed('?stage=DELIVERED')).toEqual([finished]);
  });

  it('orders once when the request is repeated at the same moment', async () => {
    const [lab, patient] = await Promise.all([createLab(), createPatient()]);
    const key = randomUUID();
    const results = await Promise.all(
      [1, 2, 3].map(() => order(lab.desk.api, patient.patientId, key)),
    );
    expect(new Set(results.map((res) => res.body.id)).size).toBe(1);
    expect(await db.labOrder.count({ where: { patientId: patient.patientId } })).toBe(1);
  });
});

describe('report reminder', () => {
  it('goes out once, after a week, and only for unopened reports', async () => {
    const [lab, forgetful, quick] = await Promise.all([
      createLab(),
      createPatient(),
      createPatient(),
    ]);
    const [unopened, opened] = await Promise.all([
      approvedTest(lab, forgetful.patientId),
      approvedTest(lab, quick.patientId),
    ]);
    await quick.api.post(`/lab/reports/${opened}/open`).expect(200);
    const reminders = () =>
      db.notification.findMany({
        where: {
          type: 'REPORT_REMINDER',
          patientId: { in: [forgetful.patientId, quick.patientId] },
        },
      });
    await queueReportReminders(ctx);
    expect(await reminders()).toHaveLength(0);

    const updatedAt = new Date(Date.now() - 8 * DAY_MS);
    await db.labOrderItem.updateMany({
      where: { id: { in: [unopened, opened] } },
      data: { updatedAt },
    });
    await queueReportReminders(ctx);
    await queueReportReminders(ctx);
    expect((await reminders()).map(({ patientId }) => patientId)).toEqual([forgetful.patientId]);
  });
});
