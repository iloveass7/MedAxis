import { randomUUID } from 'node:crypto';
import type { AppContext } from '../lib/context.js';
import { dhakaDay, dhakaTime } from '../lib/dhaka-time.js';
import { loadActor, type Actor } from '../middleware/authenticate.js';
import { recordMoney } from '../modules/billing/billing.service.js';
import { bookAppointment } from '../modules/booking/booking.service.js';
import {
  approveResult,
  collectSample,
  createLabOrder,
  enterResult,
  startProcessing,
} from '../modules/lab/lab.service.js';
import { callNext, moveAppointment } from '../modules/queue/queue.service.js';

/** Uses the same services as real people, so demo records obey every rule and are audited. */
export async function seedActivity(ctx: AppContext): Promise<void> {
  const { db } = ctx;
  if ((await db.appointment.count()) > 0 || (await db.labOrder.count()) > 0) return;

  const actorFor = async (login: string): Promise<Actor> => {
    const user = await db.user.findUniqueOrThrow({ where: { email: `${login}@medaxis.example` } });
    const actor = await loadActor(db, user.id);
    if (!actor) throw new Error(`Demo account ${login} is not active`);
    return actor;
  };
  const patientNamed = async (name: string) =>
    (await db.patient.findFirstOrThrow({ where: { name } })).id;
  const [desk, technician, pathologist, farhana, rafiqul] = (await Promise.all(
    ['reception', 'lab', 'pathologist', 'patient', 'patient2'].map(actorFor),
  )) as [Actor, Actor, Actor, Actor, Actor];

  // A running queue, if the all-day demo session is still open.
  const session = await db.session.findFirst({
    where: {
      doctor: { bmdcNumber: 'BMDC-41209' },
      startsAt: { gte: dhakaTime(dhakaDay(new Date())) },
      endsAt: { gt: new Date() },
    },
    orderBy: { startsAt: 'asc' },
  });
  if (session && dhakaDay(session.startsAt) === dhakaDay(new Date())) {
    const book = (actor: Actor, patientId: string) =>
      bookAppointment(ctx, actor, {
        sessionId: session.id,
        patientId,
        idempotencyKey: randomUUID(),
      });
    const walkIns = await Promise.all(
      ['Salma Begum', 'Tariqul Alam', 'Ayaan Rahman'].map(patientNamed),
    );
    for (const patientId of walkIns) {
      const { id } = await book(desk, patientId);
      await moveAppointment(ctx, desk, id, 'CHECK_IN');
    }
    await book(rafiqul, rafiqul.patientId!);
    await book(farhana, farhana.patientId!);
    await callNext(ctx, desk, session.id, null);
  }

  // One finished report, one waiting for approval and one new order.
  const testId = async (name: string) =>
    (await db.labTest.findUniqueOrThrow({ where: { name } })).id;
  const order = async (patientId: string, name: string) => {
    const created = await createLabOrder(ctx, desk, {
      patientId,
      testIds: [await testId(name)],
      idempotencyKey: randomUUID(),
    });
    return created.items[0]!.id;
  };
  const process = async (itemId: string, values: Record<string, number>) => {
    await collectSample(ctx, technician, itemId, 1);
    await startProcessing(ctx, technician, itemId, 2);
    await enterResult(ctx, technician, itemId, 3, values);
  };
  const cbc = await order(farhana.patientId!, 'Complete Blood Count (CBC)');
  await process(cbc, { hemoglobin: 10.8, wbc: 7.2, platelets: 260 });
  await approveResult(ctx, pathologist, cbc, 4);
  await process(await order(rafiqul.patientId!, 'HbA1c'), { hba1c: 6.4 });
  await order(farhana.patientId!, 'Lipid Profile');

  // Part of one bill is paid, which leaves a balance to collect.
  const bill = await db.invoiceItem.findFirstOrThrow({ where: { labItemId: cbc } });
  await recordMoney(ctx, desk, {
    invoiceId: bill.invoiceId,
    type: 'PAYMENT',
    amountPaisa: 40_000,
    idempotencyKey: randomUUID(),
  });
  ctx.logger.info('Demo activity created');
}
