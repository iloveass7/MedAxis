import { randomUUID } from 'node:crypto';
import type { AppContext } from '../../lib/context.js';
import { DAY_MS, dhakaDay, dhakaTime } from '../../lib/dhaka-time.js';
import type { Transaction } from '../../lib/prisma.js';
import { placeInQueue } from '../queue/queue.rules.js';
import {
  messages,
  type AccountEmailType,
  type Message,
  type NotificationType,
} from './notifications.messages.js';

interface NewNotification extends Message {
  patient: { id: string; email: string | null };
  type: NotificationType;
  /** Two notifications with the same key are one. The first is kept. */
  dedupeKey: string;
  branchId: string;
  sessionId?: string;
}

/**
 * Saves emails in the same transaction as the change that caused them, so a crash can lose
 * neither. They are sent afterwards by `sendDueNotifications`.
 */
export async function queueNotifications(
  tx: Transaction,
  notifications: NewNotification[],
): Promise<void> {
  await tx.notification.createMany({
    data: notifications.map(({ patient, ...rest }) => ({
      ...rest,
      patientId: patient.id,
      recipient: patient.email,
      status: patient.email ? ('PENDING' as const) : ('NO_EMAIL' as const),
    })),
    skipDuplicates: true,
  });
}

/** For emails about an account rather than a patient's care. */
export async function queueAccountEmail(
  tx: Transaction,
  user: { id: string; email: string },
  type: AccountEmailType,
  message: Message,
): Promise<void> {
  await tx.notification.create({
    data: { ...message, userId: user.id, recipient: user.email, type, dedupeKey: randomUUID() },
  });
}

const visitDetails = {
  patient: { select: { id: true, name: true, email: true } },
  session: {
    include: {
      branch: { select: { name: true } },
      doctor: { select: { staff: { select: { name: true } } } },
    },
  },
} as const;

type VisitRow = Awaited<ReturnType<typeof findVisits>>[number];

export function findVisits(tx: Transaction, appointmentIds: string[]) {
  return tx.appointment.findMany({
    where: { id: { in: appointmentIds } },
    include: visitDetails,
  });
}

export const visitOf = ({ env }: AppContext, { id, serialNo, session }: VisitRow) => ({
  doctor: session.doctor.staff.name,
  branch: session.branch.name,
  startsAt: session.startsAt,
  serialNo,
  link: `${env.WEB_ORIGIN}/appointments/${id}`,
});

export async function queueBookingConfirmation(
  ctx: AppContext,
  tx: Transaction,
  appointmentId: string,
): Promise<void> {
  const visits = await findVisits(tx, [appointmentId]);
  await queueNotifications(
    tx,
    visits.map((visit) => ({
      ...messages.bookingConfirmed(visit.patient.name, visitOf(ctx, visit)),
      patient: visit.patient,
      type: 'BOOKING_CONFIRMED' as const,
      sessionId: visit.sessionId,
      branchId: visit.session.branchId,
      dedupeKey: `booked:${visit.id}`,
    })),
  );
}

const NEAR_PEOPLE_AHEAD = 2;

/** Call after any change to a running queue. Each patient is told only once. */
export async function queueTurnNear(
  ctx: AppContext,
  tx: Transaction,
  sessionId: string,
): Promise<void> {
  const session = await tx.session.findUniqueOrThrow({
    where: { id: sessionId },
    include: { appointments: true },
  });
  if (session.status !== 'IN_PROGRESS') return;
  const near = session.appointments.filter(({ id }) => {
    const place = placeInQueue(session, session.appointments, id);
    return place && place.peopleAhead <= NEAR_PEOPLE_AHEAD;
  });
  const visits = await findVisits(
    tx,
    near.map(({ id }) => id),
  );
  await queueNotifications(
    tx,
    visits.map((visit) => ({
      ...messages.turnNear(visit.patient.name, visitOf(ctx, visit)),
      patient: visit.patient,
      type: 'TURN_NEAR' as const,
      sessionId,
      branchId: session.branchId,
      dedupeKey: `near:${visit.id}`,
    })),
  );
}

const REMINDER_HOUR = 7;

/** Reads what is due from the database, so a server that slept through 7 AM catches up. */
export async function queueReminders(ctx: AppContext, now = new Date()): Promise<void> {
  const today = dhakaDay(now);
  if (now < dhakaTime(today, REMINDER_HOUR)) return;
  const appointments = await ctx.db.appointment.findMany({
    where: {
      status: 'BOOKED',
      // Someone who booked today does not need a reminder.
      createdAt: { lt: dhakaTime(today) },
      session: {
        status: 'SCHEDULED',
        startsAt: { gt: now, lt: new Date(dhakaTime(today).getTime() + DAY_MS) },
      },
    },
    include: visitDetails,
  });
  await queueNotifications(
    ctx.db,
    appointments.map((visit) => ({
      ...messages.reminder(visit.patient.name, visitOf(ctx, visit)),
      patient: visit.patient,
      type: 'APPOINTMENT_REMINDER' as const,
      sessionId: visit.sessionId,
      branchId: visit.session.branchId,
      dedupeKey: `reminder:${visit.id}`,
    })),
  );
}

export const MAX_ATTEMPTS = 5;
const BATCH_SIZE = 20;
const TURN_NEAR_LIFETIME_MS = 30 * 60_000;

interface ClaimedNotification {
  id: string;
  recipient: string;
  subject: string;
  body: string;
  attempts: number;
}

/**
 * Claiming moves the next attempt into the future before sending. Two servers therefore never
 * take the same email, and one lost in a crash is tried again later.
 */
function claimDue(ctx: AppContext): Promise<ClaimedNotification[]> {
  return ctx.db.$queryRaw<ClaimedNotification[]>`
    UPDATE notifications
    SET attempts = attempts + 1,
        send_after = now() + (ARRAY[1, 5, 15, 60, 240])[least(attempts + 1, 5)] * interval '1 minute'
    WHERE id IN (
      SELECT id FROM notifications
      WHERE status = 'PENDING' AND send_after <= now()
      ORDER BY send_after
      LIMIT ${BATCH_SIZE}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, recipient, subject, body, attempts`;
}

export async function sendDueNotifications(ctx: AppContext): Promise<void> {
  // "Your turn is near" is wrong by the time a long-sleeping server wakes up.
  await ctx.db.notification.updateMany({
    where: {
      status: 'PENDING',
      type: 'TURN_NEAR',
      createdAt: { lt: new Date(Date.now() - TURN_NEAR_LIFETIME_MS) },
    },
    data: { status: 'FAILED', lastError: 'Too late to be useful' },
  });

  let batch: ClaimedNotification[];
  do {
    batch = await claimDue(ctx);
    await Promise.all(
      batch.map(async ({ id, recipient, subject, body, attempts }) => {
        // `updateMany`, because cancelling a session may delete the row while it is being sent.
        try {
          await ctx.mailer({ to: recipient, subject, body });
          await ctx.db.notification.updateMany({
            where: { id },
            data: { status: 'SENT', sentAt: new Date(), lastError: null },
          });
        } catch (error) {
          ctx.logger.warn({ notificationId: id, attempts }, 'Email was not sent');
          await ctx.db.notification.updateMany({
            where: { id },
            data: {
              status: attempts >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING',
              lastError: error instanceof Error ? error.message.slice(0, 300) : 'Unknown error',
            },
          });
        }
      }),
    );
  } while (batch.length === BATCH_SIZE);
}
