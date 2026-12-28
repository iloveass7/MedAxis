import type { Appointment, AppointmentStatus, Session } from '../../generated/prisma/client.js';
import type { AppContext } from '../../lib/context.js';
import { dhakaDay } from '../../lib/dhaka-time.js';
import { AppError } from '../../lib/errors.js';
import type { Transaction } from '../../lib/prisma.js';
import { sessionRoom } from '../../lib/realtime.js';
import { forbidden, type Actor } from '../../middleware/authenticate.js';
import { recordAudit } from '../audit/audit.service.js';
import { voidUnpaidInvoices } from '../billing/billing.service.js';
import { findAppointment } from '../booking/booking.service.js';
import { queueTurnNear } from '../notifications/notifications.service.js';
import {
  assertOpen,
  canManageSession,
  lockSession,
  worksAtDesk,
} from '../sessions/sessions.access.js';
import { inQueueOrder, rejoinPosition } from './queue.rules.js';

function assertToday(session: Session): void {
  if (dhakaDay(session.startsAt) !== dhakaDay(new Date())) {
    throw new AppError(409, 'NOT_TODAY', 'This session is not today.');
  }
}

type AppointmentAction = 'CHECK_IN' | 'SKIP' | 'REJOIN' | 'NO_SHOW';

const actions: Record<
  AppointmentAction,
  { from: AppointmentStatus[]; to: AppointmentStatus; audit: string }
> = {
  CHECK_IN: { from: ['BOOKED'], to: 'CHECKED_IN', audit: 'PATIENT_CHECKED_IN' },
  SKIP: { from: ['IN_CONSULTATION'], to: 'SKIPPED', audit: 'PATIENT_SKIPPED' },
  REJOIN: { from: ['SKIPPED'], to: 'CHECKED_IN', audit: 'PATIENT_REJOINED' },
  NO_SHOW: { from: ['BOOKED', 'CHECKED_IN', 'SKIPPED'], to: 'NO_SHOW', audit: 'PATIENT_NO_SHOW' },
};

export async function moveAppointment(
  ctx: AppContext,
  actor: Actor,
  appointmentId: string,
  action: AppointmentAction,
): Promise<void> {
  const { sessionId } = await findAppointment(ctx, appointmentId);
  const { from, to, audit } = actions[action];

  await ctx.db.$transaction(async (tx) => {
    const session = await lockSession(tx, sessionId);
    // Skipping a patient is a doctor's decision. The rest is ordinary desk work.
    const allowed =
      canManageSession(actor, session) || (action !== 'SKIP' && worksAtDesk(actor, session));
    if (!allowed) throw forbidden();
    assertOpen(session);
    assertToday(session);

    const appointments = await tx.appointment.findMany({ where: { sessionId } });
    const appointment = appointments.find(({ id }) => id === appointmentId)!;
    if (!from.includes(appointment.status)) {
      throw new AppError(409, 'QUEUE_CHANGED', 'The queue has changed. Please check it again.');
    }
    const position = action === 'REJOIN' ? rejoinPosition(appointments) : null;

    await tx.appointment.update({
      where: { id: appointmentId },
      data: {
        status: to,
        checkedInAt: action === 'CHECK_IN' ? new Date() : undefined,
        queuePosition: position ?? undefined,
      },
    });
    if (to === 'NO_SHOW') await voidUnpaidInvoices(tx, [appointmentId]);
    await recordAudit(tx, {
      actorId: actor.userId,
      branchId: session.branchId,
      action: audit,
      entity: 'APPOINTMENT',
      entityId: appointmentId,
      before: { status: appointment.status },
      after: { status: to },
    });
    await queueTurnNear(ctx, tx, sessionId);
  });
  ctx.outbox.wake();
  ctx.realtime.changed(sessionRoom(sessionId));
}

async function completeCurrent(tx: Transaction, current: Appointment | undefined): Promise<void> {
  if (!current) return;
  await tx.appointment.update({
    where: { id: current.id },
    data: { status: 'COMPLETED', finishedAt: new Date() },
  });
}

/**
 * Finishes the current patient and calls the next one. The caller says who they believe is
 * inside, so two people pressing the button together do not call two patients.
 */
export async function callNext(
  ctx: AppContext,
  actor: Actor,
  sessionId: string,
  expectedCurrentId: string | null,
): Promise<Appointment | null> {
  const next = await ctx.db.$transaction(async (tx) => {
    const session = await lockSession(tx, sessionId);
    if (!canManageSession(actor, session)) throw forbidden();
    assertOpen(session);
    assertToday(session);

    const appointments = await tx.appointment.findMany({ where: { sessionId } });
    const current = appointments.find(({ status }) => status === 'IN_CONSULTATION');
    if ((current?.id ?? null) !== expectedCurrentId) {
      throw new AppError(409, 'QUEUE_CHANGED', 'The queue has changed. Please check it again.');
    }

    const [following] = inQueueOrder(appointments.filter(({ status }) => status === 'CHECKED_IN'));
    if (!current && !following) {
      throw new AppError(409, 'NOBODY_WAITING', 'No checked-in patient is waiting.');
    }
    await completeCurrent(tx, current);
    if (following) {
      await tx.appointment.update({
        where: { id: following.id },
        data: { status: 'IN_CONSULTATION', calledAt: new Date() },
      });
    }
    await tx.session.update({
      where: { id: sessionId },
      // An announced delay is over once the next patient goes in.
      data: { status: 'IN_PROGRESS', delayMinutes: following ? 0 : undefined },
    });
    await recordAudit(tx, {
      actorId: actor.userId,
      branchId: session.branchId,
      action: following ? 'PATIENT_CALLED' : 'CONSULTATION_COMPLETED',
      entity: 'APPOINTMENT',
      entityId: (following ?? current)!.id,
      after: {
        completedSerial: current?.serialNo ?? null,
        calledSerial: following?.serialNo ?? null,
      },
    });
    await queueTurnNear(ctx, tx, sessionId);
    return following ?? null;
  });
  ctx.outbox.wake();
  ctx.realtime.changed(sessionRoom(sessionId));
  return next;
}

export async function finishSession(
  ctx: AppContext,
  actor: Actor,
  sessionId: string,
): Promise<void> {
  await ctx.db.$transaction(async (tx) => {
    const session = await lockSession(tx, sessionId);
    if (!canManageSession(actor, session)) throw forbidden();
    if (session.status !== 'IN_PROGRESS') {
      throw new AppError(409, 'NOT_STARTED', 'Only a session that has started can be finished.');
    }
    const appointments = await tx.appointment.findMany({ where: { sessionId } });
    if (appointments.some(({ status }) => status === 'CHECKED_IN')) {
      throw new AppError(409, 'PATIENTS_WAITING', 'Checked-in patients are still waiting.');
    }
    await completeCurrent(
      tx,
      appointments.find(({ status }) => status === 'IN_CONSULTATION'),
    );
    const absent = appointments.filter(({ status }) => status === 'BOOKED' || status === 'SKIPPED');
    const absentIds = absent.map(({ id }) => id);
    await tx.appointment.updateMany({
      where: { id: { in: absentIds } },
      data: { status: 'NO_SHOW' },
    });
    await voidUnpaidInvoices(tx, absentIds);
    await tx.session.update({ where: { id: sessionId }, data: { status: 'COMPLETED' } });
    await recordAudit(tx, {
      actorId: actor.userId,
      branchId: session.branchId,
      action: 'SESSION_FINISHED',
      entity: 'SESSION',
      entityId: sessionId,
      after: { noShows: absentIds.length },
    });
  });
  ctx.realtime.changed(sessionRoom(sessionId));
}
