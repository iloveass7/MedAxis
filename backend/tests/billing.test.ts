import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { dhakaDay } from '../src/lib/dhaka-time.js';
import { book, createClinic, createPatient, createStaff, db, type Api } from './support.js';

afterAll(() => db.$disconnect());

const FEE = 120_000;

/** A booked patient with an unpaid consultation invoice. */
async function createBill() {
  const [clinic, patient] = await Promise.all([createClinic(), createPatient()]);
  const branchId = clinic.branch.id;
  const [finance, head] = await Promise.all([
    createStaff('FINANCE', { branchId }),
    createStaff('FINANCE', { branchId, isDeptHead: true }),
  ]);
  const appointmentId: string = (await book(patient.api, clinic.session.id)).body.id;
  const { invoiceId } = await db.invoiceItem.findFirstOrThrow({ where: { appointmentId } });
  const read = async () => (await finance.api.get(`/billing/invoices/${invoiceId}`)).body;
  return { ...clinic, patient, finance, head, appointmentId, invoiceId, read };
}

const pay = (api: Api, id: string, amountPaisa: number, key = randomUUID()) =>
  api.post(`/billing/invoices/${id}/payments`).set('Idempotency-Key', key).send({ amountPaisa });

const refund = (api: Api, id: string, amountPaisa: number, key = randomUUID()) =>
  api
    .post(`/billing/invoices/${id}/refunds`)
    .set('Idempotency-Key', key)
    .send({ amountPaisa, reason: 'Session was cancelled' });

const discount = (api: Api, id: string, discountPaisa: number) =>
  api.put(`/billing/invoices/${id}/discount`).send({ discountPaisa, reason: 'Staff family' });

describe('payments', () => {
  it('accepts part payments and never more than is due', async () => {
    const { desk, invoiceId, read } = await createBill();
    expect(await read()).toMatchObject({ totalPaisa: FEE, paidPaisa: 0, duePaisa: FEE });
    expect((await pay(desk.api, invoiceId, 50_000)).status).toBe(201);
    expect(await read()).toMatchObject({ paidPaisa: 50_000, duePaisa: 70_000 });
    expect((await pay(desk.api, invoiceId, 70_001)).body.error.code).toBe('AMOUNT_TOO_HIGH');
    expect((await pay(desk.api, invoiceId, 70_000)).status).toBe(201);
    expect(await read()).toMatchObject({ duePaisa: 0 });
  });

  it('charges once when the request is repeated, even at the same moment', async () => {
    const { desk, invoiceId, read } = await createBill();
    const key = randomUUID();
    const results = await Promise.all([1, 2, 3].map(() => pay(desk.api, invoiceId, 30_000, key)));
    expect(new Set(results.map((res) => res.body.id)).size).toBe(1);
    expect(await read()).toMatchObject({ paidPaisa: 30_000 });
    expect((await pay(desk.api, invoiceId, 40_000, key)).body.error.code).toBe('KEY_REUSED');
  });

  it('does not let two desks collect the same balance', async () => {
    const { desk, finance, invoiceId, read } = await createBill();
    const results = await Promise.all([
      pay(desk.api, invoiceId, FEE),
      pay(finance.api, invoiceId, FEE),
    ]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(await read()).toMatchObject({ paidPaisa: FEE, duePaisa: 0 });
  });
});

describe('refunds', () => {
  it('cannot exceed what was paid, even when two are sent at once', async () => {
    const { desk, finance, head, invoiceId, read } = await createBill();
    await pay(desk.api, invoiceId, 100_000);
    const results = await Promise.all([
      refund(finance.api, invoiceId, 60_000),
      refund(head.api, invoiceId, 60_000),
    ]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(await read()).toMatchObject({ paidPaisa: 40_000 });
  });

  it('can only be issued by finance or an admin', async () => {
    const [{ desk, doctor, patient, finance, invoiceId }, admin] = await Promise.all([
      createBill(),
      createStaff('ADMIN'),
    ]);
    await pay(desk.api, invoiceId, 50_000);
    for (const { api } of [desk, doctor, patient]) {
      expect((await refund(api, invoiceId, 1000)).status).toBe(403);
    }
    expect((await refund(finance.api, invoiceId, 1000)).status).toBe(201);
    expect((await refund(admin.api, invoiceId, 1000)).status).toBe(201);
  });

  it('are listed after a cancelled session, and close the invoice once paid back', async () => {
    const { desk, doctor, finance, session, invoiceId, read } = await createBill();
    await pay(desk.api, invoiceId, 80_000);
    await doctor.api
      .post(`/sessions/${session.id}/cancel`)
      .send({ reason: 'Family emergency' })
      .expect(200);

    expect(await read()).toMatchObject({ duePaisa: 0, refundDuePaisa: 80_000, status: 'OPEN' });
    const list = await finance.api.get('/billing/invoices?filter=refund');
    expect(list.body.items.map(({ id }: { id: string }) => id)).toEqual([invoiceId]);
    expect((await pay(desk.api, invoiceId, 1000)).status).toBe(409);

    await refund(finance.api, invoiceId, 80_000);
    expect(await read()).toMatchObject({ refundDuePaisa: 0, status: 'VOID' });
  });
});

describe('invoices of visits that do not happen', () => {
  it('are closed when unpaid', async () => {
    const cancelled = await createBill();
    await cancelled.patient.api
      .post(`/appointments/${cancelled.appointmentId}/cancel`)
      .send({})
      .expect(204);
    expect(await cancelled.read()).toMatchObject({ status: 'VOID', duePaisa: 0 });

    const absent = await createBill();
    await absent.desk.api.post(`/appointments/${absent.appointmentId}/no-show`).expect(204);
    expect(await absent.read()).toMatchObject({ status: 'VOID', duePaisa: 0 });
  });

  it('never lose a payment made at the moment of cancelling', async () => {
    const { desk, patient, appointmentId, invoiceId, read } = await createBill();
    const [paid] = await Promise.all([
      pay(desk.api, invoiceId, FEE),
      patient.api.post(`/appointments/${appointmentId}/cancel`).send({}),
    ]);
    const invoice = await read();
    if (paid.status === 201) {
      expect(invoice).toMatchObject({ status: 'OPEN', refundDuePaisa: FEE });
    } else {
      expect(invoice).toMatchObject({ status: 'VOID', paidPaisa: 0 });
    }
  });
});

describe('discounts', () => {
  it('need a department head above the limit', async () => {
    const { desk, finance, head, invoiceId, read } = await createBill();
    expect((await discount(desk.api, invoiceId, 12_000)).status).toBe(204);
    expect((await discount(finance.api, invoiceId, 12_001)).body.error.code).toBe('HEAD_NEEDED');
    expect((await discount(head.api, invoiceId, 50_000)).status).toBe(204);
    expect(await read()).toMatchObject({ totalPaisa: 70_000, duePaisa: 70_000 });
    expect((await discount(head.api, invoiceId, FEE + 1)).status).toBe(409);
  });

  it('given after payment show the difference as a refund to make', async () => {
    const { desk, head, invoiceId, read } = await createBill();
    await pay(desk.api, invoiceId, FEE);
    await discount(head.api, invoiceId, 20_000);
    expect(await read()).toMatchObject({ duePaisa: 0, refundDuePaisa: 20_000 });
  });
});

describe('access', () => {
  it('keeps bills to the patient and the branch', async () => {
    const [bill, other, stranger] = await Promise.all([
      createBill(),
      createBill(),
      createPatient(),
    ]);
    const path = `/billing/invoices/${bill.invoiceId}`;
    expect((await bill.patient.api.get(path)).status).toBe(200);
    expect((await stranger.api.get(path)).status).toBe(404);
    expect((await other.finance.api.get(path)).status).toBe(404);
    expect((await bill.doctor.api.get(path)).status).toBe(404);
    expect((await pay(other.finance.api, bill.invoiceId, 100)).status).toBe(404);
    expect((await stranger.api.get('/billing/invoices/mine')).body).toEqual([]);
    const list = await other.finance.api.get(`/billing/invoices?search=${bill.invoiceId}`);
    expect(list.body.items).toEqual([]);
  });

  it('treats % in a search as an ordinary character', async () => {
    const { finance } = await createBill();
    expect((await finance.api.get('/billing/invoices?search=%25')).body.total).toBe(0);
    expect((await finance.api.get('/billing/invoices?search=INV-')).body.total).toBe(1);
  });
});

describe('daily report', () => {
  it('adds up payments and refunds for the branch only', async () => {
    const [bill, other] = await Promise.all([createBill(), createBill()]);
    await pay(bill.desk.api, bill.invoiceId, 90_000);
    await refund(bill.finance.api, bill.invoiceId, 10_000);
    await pay(other.desk.api, other.invoiceId, 5_000);

    const today = dhakaDay(new Date());
    const path = `/billing/report?from=${today}&to=${today}`;
    const { body } = await bill.finance.api.get(path);
    expect(body.days).toEqual([
      {
        day: today,
        branch: bill.branch.name,
        collectedPaisa: 90_000,
        refundedPaisa: 10_000,
        payments: 1,
      },
    ]);
    expect(body.outstandingPaisa).toBe(40_000);
    expect((await bill.desk.api.get(path)).status).toBe(403);
    const crossBranch = await bill.finance.api.get(`${path}&branchId=${other.branch.id}`);
    expect(crossBranch.status).toBe(403);
  });
});
