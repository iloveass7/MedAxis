import type { AppContext } from '../lib/context.js';
import { DAY_MS, dhakaDay, dhakaTime } from '../lib/dhaka-time.js';
import { loadActor, type Actor } from '../middleware/authenticate.js';
import { recordMoney, setDiscount } from '../modules/billing/billing.service.js';
import { bookAppointment } from '../modules/booking/booking.service.js';
import {
  approveResult,
  collectSample,
  createLabOrder,
  enterResult,
  handOverReport,
  rejectSample,
  startProcessing,
} from '../modules/lab/lab.service.js';
import { callNext, moveAppointment } from '../modules/queue/queue.service.js';
import { cancelSession, delaySession } from '../modules/sessions/session-changes.service.js';
import { extraPatientNames, resultRanges } from './demo-more.js';

const MINUTE_MS = 60_000;

/** Doctor (by BMDC number), the desk that books, and how many walk-ins to add each day. */
const bookings: [bmdcNumber: string, desk: string, patients: number][] = [
  ['BMDC-41209', 'reception', 7],
  ['BMDC-50211', 'reception', 6],
  ['BMDC-44718', 'reception', 7],
  ['BMDC-38914', 'reception.gulshan', 6],
  ['BMDC-47302', 'reception.gulshan', 5],
  ['BMDC-39655', 'reception.uttara', 5],
];

const labs: [branch: string, desk: string, technician: string, pathologist: string][] = [
  ['dhanmondi', 'reception', 'lab', 'pathologist'],
  ['gulshan', 'reception.gulshan', 'lab.gulshan', 'pathologist.gulshan'],
  ['uttara', 'reception.uttara', 'lab.uttara', 'pathologist.uttara'],
];
/** One test for each stage, so every column of the work list has something in it. */
const labPlan: [test: string, steps: number][] = [
  ['Complete Blood Count (CBC)', 0],
  ['Lipid Profile', 1],
  ['HbA1c', 2],
  ['Serum Creatinine', 3],
  ['Fasting Blood Sugar', 4],
  ['Complete Blood Count (CBC)', 5],
];

/**
 * A working day for the demo site: bookings, a moving queue, lab tests and payments. It uses the
 * same services as real people, so every record obeys the rules, is audited and sends its email.
 * It runs every hour. Each part is added once a day, and the queues start when sessions do.
 */
export async function seedToday(ctx: AppContext, now = new Date()): Promise<void> {
  const { db, logger } = ctx;
  const day = dhakaDay(now);
  const dayNumber = Math.floor(dhakaTime(day).getTime() / DAY_MS);

  const actors = new Map<string, Actor>();
  const actorFor = async (login: string): Promise<Actor> => {
    const known = actors.get(login);
    if (known) return known;
    const user = await db.user.findUniqueOrThrow({ where: { email: `${login}@medaxis.example` } });
    const actor = await loadActor(db, user.id);
    if (!actor) throw new Error(`Demo account ${login} is not active`);
    actors.set(login, actor);
    return actor;
  };
  /** One part may fail, for example because a visitor changed the queue. The rest still runs. */
  const attempt = async (part: string, work: () => Promise<void>) => {
    try {
      await work();
    } catch (error) {
      logger.warn({ err: error, part }, 'Part of the demo day was skipped');
    }
  };

  const found = await db.patient.findMany({
    where: { name: { in: extraPatientNames }, userId: null },
  });
  const pool = extraPatientNames.flatMap(
    (name) => found.find((patient) => patient.name === name) ?? [],
  );
  if (pool.length === 0) return;
  let turn = dayNumber * 5;
  const nextPatient = () => pool[turn++ % pool.length]!.id;

  for (const [bmdcNumber, deskLogin, patients] of bookings) {
    await attempt(`queue ${bmdcNumber}`, async () => {
      const key = `demo-${day}-${bmdcNumber}-`;
      const session = await db.session.findFirst({
        where: {
          doctor: { bmdcNumber },
          startsAt: { gte: dhakaTime(day), lt: new Date(dhakaTime(day).getTime() + DAY_MS) },
          endsAt: { gt: now },
          status: { in: ['SCHEDULED', 'IN_PROGRESS'] },
        },
      });
      const chosen = Array.from({ length: patients }, nextPatient);
      if (!session) return;
      const desk = await actorFor(deskLogin);

      const booked = { sessionId: session.id, idempotencyKey: { startsWith: key } };
      if ((await db.appointment.count({ where: booked })) === 0) {
        for (const [index, patientId] of chosen.entries()) {
          // The patients who can sign in sit in the middle, with people ahead of them.
          if (bmdcNumber === 'BMDC-41209' && index === 4) {
            for (const login of ['patient', 'patient2']) {
              const actor = await actorFor(login);
              const has = await db.appointment.count({
                where: { sessionId: session.id, patientId: actor.patientId! },
              });
              if (has > 0) continue;
              await bookAppointment(ctx, actor, {
                sessionId: session.id,
                patientId: actor.patientId!,
                idempotencyKey: `${key}${login}`,
              });
            }
          }
          await bookAppointment(ctx, desk, {
            sessionId: session.id,
            patientId,
            idempotencyKey: `${key}${index}`,
          });
        }
        if (bmdcNumber === 'BMDC-47302' && session.startsAt > now) {
          await delaySession(ctx, desk, session.id, 20, 'The doctor is held up at another branch');
        }
      }

      if (session.startsAt > now || session.status !== 'SCHEDULED') return;
      const waiting = await db.appointment.findMany({
        where: { sessionId: session.id, status: 'BOOKED' },
        orderBy: { serialNo: 'asc' },
      });
      for (const { id } of waiting.slice(0, 4)) await moveAppointment(ctx, desk, id, 'CHECK_IN');
      const seen = Math.min(
        2,
        Math.floor(
          (now.getTime() - session.startsAt.getTime()) / (session.slotMinutes * MINUTE_MS),
        ),
      );
      let current: string | null = null;
      for (let index = 0; index <= seen; index++) {
        current = (await callNext(ctx, desk, session.id, current))?.id ?? null;
      }
      // All of this happened within a second. Realistic times keep the estimates sensible.
      const completed = waiting.slice(0, seen);
      for (const [index, { id }] of completed.entries()) {
        const finishedAt = new Date(
          now.getTime() - (completed.length - index - 1) * 12 * MINUTE_MS,
        );
        const calledAt = new Date(finishedAt.getTime() - 11 * MINUTE_MS);
        await db.appointment.update({
          where: { id },
          data: {
            checkedInAt: new Date(calledAt.getTime() - 14 * MINUTE_MS),
            calledAt,
            finishedAt,
          },
        });
      }
      for (const { id } of waiting.slice(0, 4)) {
        const item = await db.invoiceItem.findFirst({ where: { appointmentId: id } });
        if (!item) continue;
        await recordMoney(ctx, desk, {
          invoiceId: item.invoiceId,
          type: 'PAYMENT',
          amountPaisa: item.amountPaisa,
          idempotencyKey: `${key}pay-${id}`,
        });
      }
    });
  }

  const tests = await db.labTest.findMany({ where: { name: { in: Object.keys(resultRanges) } } });
  for (const [branch, deskLogin, technicianLogin, pathologistLogin] of labs) {
    await attempt(`lab ${branch}`, async () => {
      const key = `demo-lab-${day}-${branch}-`;
      const chosen = labPlan.map(nextPatient);
      if ((await db.labOrder.count({ where: { idempotencyKey: { startsWith: key } } })) > 0) return;
      const [desk, technician, pathologist] = await Promise.all([
        actorFor(deskLogin),
        actorFor(technicianLogin),
        actorFor(pathologistLogin),
      ]);
      for (const [index, [name, steps]] of labPlan.entries()) {
        const test = tests.find((candidate) => candidate.name === name);
        if (!test) continue;
        const order = await createLabOrder(ctx, desk, {
          patientId: chosen[index]!,
          testIds: [test.id],
          idempotencyKey: `${key}${index}`,
        });
        const itemId = order.items[0]!.id;
        const values = Object.fromEntries(
          Object.entries(resultRanges[name]!).map(([field, [low, high, digits]]) => [
            field,
            Number((low + (high - low) * (((dayNumber + index) % 10) / 10)).toFixed(digits)),
          ]),
        );
        if (steps >= 1) await collectSample(ctx, technician, itemId, 1);
        if (steps >= 2) await startProcessing(ctx, technician, itemId, 2);
        if (steps >= 3) await enterResult(ctx, technician, itemId, 3, values);
        if (steps >= 4) await approveResult(ctx, pathologist, itemId, 4);
        if (steps >= 5) await handOverReport(ctx, desk, itemId, 5);
        if (steps === 1 && branch === 'gulshan') {
          await rejectSample(ctx, technician, itemId, 2, 'The sample was not enough');
        }

        const bill = await db.invoiceItem.findFirstOrThrow({ where: { labItemId: itemId } });
        // A mix of paid, part paid, discounted and unpaid bills for the finance desk.
        const pay = (amountPaisa: number) =>
          recordMoney(ctx, desk, {
            invoiceId: bill.invoiceId,
            type: 'PAYMENT',
            amountPaisa,
            idempotencyKey: `${key}pay-${index}`,
          });
        if (steps >= 4) await pay(bill.amountPaisa);
        if (steps === 3) await pay(Math.round(bill.amountPaisa / 200) * 100);
        if (steps === 2) {
          const finance = branch === 'dhanmondi' ? 'finance' : `finance.${branch}`;
          await setDiscount(
            ctx,
            await actorFor(finance),
            bill.invoiceId,
            Math.round(bill.amountPaisa / 1000) * 100,
            'Senior citizen discount',
          );
        }
        if (steps === 4 && branch === 'dhanmondi') {
          await recordMoney(ctx, await actorFor('finance'), {
            invoiceId: bill.invoiceId,
            type: 'REFUND',
            amountPaisa: 5_000,
            reason: 'Charged twice for the sample kit',
            idempotencyKey: `${key}refund`,
          });
        }
      }
    });
  }

  // Once only: a cancelled session, whose emails offer the doctor's other dates.
  await attempt('cancelled session', async () => {
    const key = 'demo-cancelled-';
    if ((await db.appointment.count({ where: { idempotencyKey: { startsWith: key } } })) > 0)
      return;
    const session = await db.session.findFirst({
      where: {
        doctor: { bmdcNumber: 'BMDC-38914' },
        status: 'SCHEDULED',
        startsAt: { gt: new Date(dhakaTime(day).getTime() + 2 * DAY_MS) },
        appointments: { none: {} },
      },
      orderBy: { startsAt: 'asc' },
    });
    if (!session) return;
    const desk = await actorFor('reception.gulshan');
    for (const [index, patient] of pool.slice(0, 4).entries()) {
      await bookAppointment(ctx, desk, {
        sessionId: session.id,
        patientId: patient.id,
        idempotencyKey: `${key}${index}`,
      });
    }
    await cancelSession(ctx, desk, session.id, 'The doctor is attending a conference');
  });
}
