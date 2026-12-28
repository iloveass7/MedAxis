import type { Appointment } from '../../generated/prisma/client.js';
import type { AppContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { isUniqueViolation } from '../../lib/prisma.js';
import { sessionRoom } from '../../lib/realtime.js';
import { forbidden, type Actor } from '../../middleware/authenticate.js';
import { recordAudit } from '../audit/audit.service.js';
import { createInvoice, voidUnpaidInvoices } from '../billing/billing.service.js';
import { queueBookingConfirmation, queueTurnNear } from '../notifications/notifications.service.js';
import { assertBookable, lockSession, worksAtDesk } from '../sessions/sessions.access.js';
import { findAvailability } from './availability.js';

interface BookingRequest {
  sessionId: string;
  patientId: string;
  idempotencyKey: string;
}

const alreadyBooked = () =>
  new AppError(409, 'ALREADY_BOOKED', 'This patient already has a serial in this session.');

export async function bookAppointment(
  ctx: AppContext,
  actor: Actor,
  { sessionId, patientId, idempotencyKey }: BookingRequest,
): Promise<Appointment> {
  try {
    const appointment = await ctx.db.$transaction(async (tx) => {
      const session = await lockSession(tx, sessionId);
      if (actor.patientId !== patientId && !worksAtDesk(actor, session)) throw forbidden();

      // The same request sent twice, for example after a lost connection.
      const earlier = await tx.appointment.findUnique({ where: { idempotencyKey } });
      if (earlier) {
        if (earlier.sessionId === sessionId && earlier.patientId === patientId) return earlier;
        throw new AppError(409, 'KEY_REUSED', 'This request was already used for another booking.');
      }

      assertBookable(session);
      const existing = await tx.appointment.findFirst({
        where: { sessionId, patientId, status: { not: 'CANCELLED' } },
      });
      if (existing) throw alreadyBooked();

      const serialNo = (await findAvailability(tx, [sessionId])).get(sessionId)?.nextSerial;
      if (!serialNo) throw new AppError(409, 'SESSION_FULL', 'This session is full.');

      const created = await tx.appointment.create({
        data: { sessionId, patientId, serialNo, queuePosition: serialNo, idempotencyKey },
      });
      await recordAudit(tx, {
        actorId: actor.userId,
        branchId: session.branchId,
        action: 'APPOINTMENT_BOOKED',
        entity: 'APPOINTMENT',
        entityId: created.id,
        after: { serialNo, sessionId },
      });
      const doctor = await tx.doctor.findUniqueOrThrow({
        where: { id: session.doctorId },
        include: { staff: { select: { name: true } } },
      });
      await createInvoice(tx, {
        patientId,
        branchId: session.branchId,
        items: [
          {
            description: `Consultation, ${doctor.staff.name}`,
            amountPaisa: doctor.feePaisa,
            appointmentId: created.id,
          },
        ],
      });
      await queueBookingConfirmation(ctx, tx, created.id);
      await queueTurnNear(ctx, tx, sessionId);
      return created;
    });
    ctx.outbox.wake();
    ctx.realtime.changed(sessionRoom(sessionId));
    return appointment;
  } catch (error) {
    // The unique indexes are a second safeguard behind the lock.
    if (isUniqueViolation(error)) throw alreadyBooked();
    throw error;
  }
}

export async function cancelAppointment(
  ctx: AppContext,
  actor: Actor,
  appointmentId: string,
  reason?: string,
): Promise<void> {
  const { sessionId } = await findAppointment(ctx, appointmentId);
  await ctx.db.$transaction(async (tx) => {
    const session = await lockSession(tx, sessionId);
    const appointment = await tx.appointment.findUniqueOrThrow({ where: { id: appointmentId } });
    if (actor.patientId !== appointment.patientId && !worksAtDesk(actor, session)) {
      throw appointmentNotFound();
    }
    if (appointment.status !== 'BOOKED' && appointment.status !== 'CHECKED_IN') {
      throw new AppError(409, 'CANNOT_CANCEL', 'This appointment can no longer be cancelled.');
    }
    await tx.appointment.update({ where: { id: appointmentId }, data: { status: 'CANCELLED' } });
    await voidUnpaidInvoices(tx, [appointmentId]);
    await recordAudit(tx, {
      actorId: actor.userId,
      branchId: session.branchId,
      action: 'APPOINTMENT_CANCELLED',
      entity: 'APPOINTMENT',
      entityId: appointmentId,
      before: { status: appointment.status },
      after: { status: 'CANCELLED' },
      reason,
    });
    await queueTurnNear(ctx, tx, sessionId);
  });
  ctx.outbox.wake();
  ctx.realtime.changed(sessionRoom(sessionId));
}

export const appointmentNotFound = () =>
  new AppError(404, 'NOT_FOUND', 'This appointment does not exist.');

export async function findAppointment({ db }: AppContext, id: string): Promise<Appointment> {
  const appointment = await db.appointment.findUnique({ where: { id } });
  if (!appointment) throw appointmentNotFound();
  return appointment;
}
