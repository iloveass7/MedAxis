import { randomUUID } from 'node:crypto';
import type { AppContext } from '../lib/context.js';
import { DAY_MS, dhakaDay, dhakaTime } from '../lib/dhaka-time.js';
import { nextPatientCode } from '../modules/patients/patients.service.js';

const HISTORY_DAYS = 14;

export const historyNames = [
  'Abdul Karim',
  'Shirin Akter',
  'Jamal Uddin',
  'Mitu Das',
  'Rashed Khan',
  'Laila Noor',
  'Sohel Rana',
  'Papia Sultana',
  'Anwar Hossain',
  'Ruma Begum',
  'Tanim Ahmed',
  'Nusrat Faria',
  'Habib Ullah',
  'Sadia Islam',
  'Monir Hossain',
  'Keya Roy',
  'Faruk Mia',
  'Jhuma Paul',
];
const comments = [
  'Listened carefully and explained everything.',
  'The queue page saved me a lot of waiting.',
  'Good advice, but the session started late.',
  null,
  'Very kind with my mother.',
  null,
];

/** The same sequence each time, so every demo site looks alike. */
export function numbers(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % below;
  };
}

/**
 * Two weeks of fictional visits, so the dashboard and ratings have something to show.
 * Written directly, because the services rightly refuse to book in the past.
 */
export async function seedHistory({ db, logger }: AppContext): Promise<void> {
  const today = dhakaTime(dhakaDay(new Date()));
  if ((await db.session.count({ where: { startsAt: { lt: today } } })) > 0) return;

  const next = numbers(20_261_228);
  await db.$transaction(
    async (tx) => {
      const [upcoming, cashier] = await Promise.all([
        tx.session.findMany({
          where: { startsAt: { gte: today, lt: new Date(today.getTime() + DAY_MS) } },
          include: { doctor: { include: { staff: true } } },
          orderBy: { startsAt: 'asc' },
        }),
        tx.user.findUniqueOrThrow({ where: { email: 'reception@medaxis.example' } }),
      ]);
      // Demo patients who can sign in get past visits too, so they can try writing a review.
      const signInPatients = await tx.patient.findMany({
        where: { email: { in: ['patient@medaxis.example', 'patient2@medaxis.example'] } },
        orderBy: { email: 'asc' },
      });
      const patientIds = signInPatients.map(({ id }) => id);
      for (const [index, name] of historyNames.entries()) {
        const { id } = await tx.patient.create({
          data: {
            patientCode: await nextPatientCode(tx),
            name,
            phone: `018${String(10_000_000 + index * 137_911).slice(0, 8)}`,
            dateOfBirth: new Date(Date.UTC(1950 + next(55), next(12), 1 + next(28))),
            createdAt: new Date(today.getTime() - (1 + next(HISTORY_DAYS)) * DAY_MS),
          },
        });
        patientIds.push(id);
      }

      const sessions = [];
      const appointments = [];
      const invoices = [];
      const items = [];
      const payments = [];
      const reviews = [];
      for (let daysAgo = HISTORY_DAYS; daysAgo >= 1; daysAgo--) {
        for (const template of upcoming) {
          const startsAt = new Date(template.startsAt.getTime() - daysAgo * DAY_MS);
          const cancelled = next(20) === 0;
          const sessionId = randomUUID();
          sessions.push({
            id: sessionId,
            doctorId: template.doctorId,
            branchId: template.branchId,
            room: template.room,
            startsAt,
            endsAt: new Date(template.endsAt.getTime() - daysAgo * DAY_MS),
            slotMinutes: template.slotMinutes,
            capacity: template.capacity,
            status: cancelled ? ('CANCELLED' as const) : ('COMPLETED' as const),
          });
          if (cancelled) continue;

          const first = next(patientIds.length);
          const visits = 3 + next(7);
          for (let index = 0; index < visits; index++) {
            const id = randomUUID();
            const absent = next(9) === 0;
            const calledAt = new Date(
              startsAt.getTime() + (index * template.slotMinutes + 5 + next(12)) * 60_000,
            );
            const finishedAt = new Date(calledAt.getTime() + (6 + next(9)) * 60_000);
            const patientId = patientIds[(first + index) % patientIds.length]!;
            appointments.push({
              id,
              sessionId,
              patientId,
              serialNo: index + 1,
              queuePosition: index + 1,
              status: absent ? ('NO_SHOW' as const) : ('COMPLETED' as const),
              idempotencyKey: randomUUID(),
              checkedInAt: absent ? null : new Date(calledAt.getTime() - (8 + next(30)) * 60_000),
              calledAt: absent ? null : calledAt,
              finishedAt: absent ? null : finishedAt,
              createdAt: new Date(startsAt.getTime() - DAY_MS),
            });
            if (absent) continue;

            const [row] = await tx.$queryRaw<
              { number: bigint }[]
            >`SELECT nextval('invoice_number_seq') AS number`;
            const invoiceId = randomUUID();
            invoices.push({
              id: invoiceId,
              number: `INV-${row!.number}`,
              patientId,
              branchId: template.branchId,
              createdAt: calledAt,
            });
            items.push({
              invoiceId,
              appointmentId: id,
              description: `Consultation, ${template.doctor.staff.name}`,
              amountPaisa: template.doctor.feePaisa,
            });
            payments.push({
              invoiceId,
              type: 'PAYMENT' as const,
              amountPaisa: template.doctor.feePaisa,
              idempotencyKey: randomUUID(),
              recordedBy: cashier.id,
              createdAt: finishedAt,
            });
            if (next(3) === 0) {
              reviews.push({
                appointmentId: id,
                rating: 3 + next(3),
                comment: comments[next(comments.length)],
                createdAt: finishedAt,
              });
            }
          }
        }
      }
      await tx.session.createMany({ data: sessions });
      await tx.appointment.createMany({ data: appointments });
      await tx.invoice.createMany({ data: invoices });
      await tx.invoiceItem.createMany({ data: items });
      await tx.payment.createMany({ data: payments });
      await tx.review.createMany({ data: reviews });
    },
    { timeout: 120_000 },
  );
  logger.info('Demo history created');
}
