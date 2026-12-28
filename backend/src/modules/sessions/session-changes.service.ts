import { randomUUID } from 'node:crypto';
import type { AppContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { branchRoom, sessionRoom } from '../../lib/realtime.js';
import { forbidden, type Actor } from '../../middleware/authenticate.js';
import { recordAudit } from '../audit/audit.service.js';
import { voidUnpaidInvoices } from '../billing/billing.service.js';
import { messages } from '../notifications/notifications.messages.js';
import { findVisits, queueNotifications, visitOf } from '../notifications/notifications.service.js';
import { assertOpen, canManageSession, lockSession } from './sessions.access.js';

const ALTERNATIVES_SHOWN = 3;
const CLOSE_AFTER_MS = 3 * 60 * 60 * 1000;

/** Cancels the session, its appointments and tells every patient, all or nothing. */
export async function cancelSession(
  ctx: AppContext,
  actor: Actor,
  sessionId: string,
  reason: string,
): Promise<{ cancelledAppointments: number }> {
  const result = await ctx.db.$transaction(async (tx) => {
    const session = await lockSession(tx, sessionId);
    if (!canManageSession(actor, session)) throw forbidden();
    assertOpen(session);

    const appointments = await tx.appointment.findMany({
      where: { sessionId, status: { in: ['BOOKED', 'CHECKED_IN', 'SKIPPED', 'IN_CONSULTATION'] } },
    });
    if (appointments.some(({ status }) => status === 'IN_CONSULTATION')) {
      throw new AppError(409, 'PATIENT_INSIDE', 'Complete the current patient’s visit first.');
    }
    const ids = appointments.map(({ id }) => id);

    await tx.session.update({ where: { id: sessionId }, data: { status: 'CANCELLED' } });
    await tx.appointment.updateMany({
      where: { id: { in: ids } },
      data: { status: 'CANCELLED' },
    });
    await voidUnpaidInvoices(tx, ids);
    // Unsent messages about this session would now be wrong.
    await tx.notification.deleteMany({ where: { sessionId, status: 'PENDING' } });

    const alternatives = await tx.session.findMany({
      where: { doctorId: session.doctorId, status: 'SCHEDULED', startsAt: { gt: new Date() } },
      orderBy: { startsAt: 'asc' },
      take: ALTERNATIVES_SHOWN,
      include: { branch: { select: { name: true } } },
    });
    const visits = await findVisits(tx, ids);
    await queueNotifications(
      tx,
      visits.map((visit) => {
        const details = visitOf(ctx, visit);
        const link = `${ctx.env.WEB_ORIGIN}/doctors?search=${encodeURIComponent(details.doctor)}`;
        return {
          ...messages.cancelled(
            visit.patient.name,
            { ...details, link },
            alternatives.map(({ branch, startsAt }) => ({ branch: branch.name, startsAt })),
          ),
          patient: visit.patient,
          type: 'SESSION_CANCELLED' as const,
          sessionId,
          branchId: session.branchId,
          dedupeKey: `cancelled:${visit.id}`,
        };
      }),
    );
    await recordAudit(tx, {
      actorId: actor.userId,
      branchId: session.branchId,
      action: 'SESSION_CANCELLED',
      entity: 'SESSION',
      entityId: sessionId,
      before: { status: session.status },
      after: { status: 'CANCELLED', cancelledAppointments: ids.length },
      reason,
    });
    return { branchId: session.branchId, cancelledAppointments: ids.length };
  });
  ctx.outbox.wake();
  ctx.realtime.changed(sessionRoom(sessionId), branchRoom(result.branchId));
  return { cancelledAppointments: result.cancelledAppointments };
}

export async function delaySession(
  ctx: AppContext,
  actor: Actor,
  sessionId: string,
  delayMinutes: number,
  reason: string,
): Promise<void> {
  const branchId = await ctx.db.$transaction(async (tx) => {
    const session = await lockSession(tx, sessionId);
    if (!canManageSession(actor, session)) throw forbidden();
    assertOpen(session);

    await tx.session.update({ where: { id: sessionId }, data: { delayMinutes } });
    const waiting = await tx.appointment.findMany({
      where: { sessionId, status: { in: ['BOOKED', 'CHECKED_IN'] } },
      select: { id: true },
    });
    const visits = await findVisits(
      tx,
      waiting.map(({ id }) => id),
    );
    const announcement = randomUUID();
    await queueNotifications(
      tx,
      visits.map((visit) => ({
        ...messages.delayed(visit.patient.name, visitOf(ctx, visit), delayMinutes),
        patient: visit.patient,
        type: 'SESSION_DELAYED' as const,
        sessionId,
        branchId: session.branchId,
        dedupeKey: `delayed:${announcement}:${visit.id}`,
      })),
    );
    await recordAudit(tx, {
      actorId: actor.userId,
      branchId: session.branchId,
      action: 'SESSION_DELAYED',
      entity: 'SESSION',
      entityId: sessionId,
      before: { delayMinutes: session.delayMinutes },
      after: { delayMinutes },
      reason,
    });
    return session.branchId;
  });
  ctx.outbox.wake();
  ctx.realtime.changed(sessionRoom(sessionId), branchRoom(branchId));
}

/** Closes sessions that nobody finished, some hours after their planned end. */
export async function closeForgottenSessions(ctx: AppContext): Promise<void> {
  const forgotten = {
    status: { in: ['SCHEDULED' as const, 'IN_PROGRESS' as const] },
    endsAt: { lt: new Date(Date.now() - CLOSE_AFTER_MS) },
  };
  const sessions = await ctx.db.session.findMany({ where: forgotten, select: { id: true } });
  for (const { id: sessionId } of sessions) {
    await ctx.db.$transaction(async (tx) => {
      const session = await lockSession(tx, sessionId);
      const { count } = await tx.session.updateMany({
        where: { id: sessionId, ...forgotten },
        data: { status: 'COMPLETED' },
      });
      if (count === 0) return;
      await tx.appointment.updateMany({
        where: { sessionId, status: 'IN_CONSULTATION' },
        data: { status: 'COMPLETED' },
      });
      const absent = await tx.appointment.findMany({
        where: { sessionId, status: { in: ['BOOKED', 'CHECKED_IN', 'SKIPPED'] } },
        select: { id: true },
      });
      const absentIds = absent.map(({ id }) => id);
      await tx.appointment.updateMany({
        where: { id: { in: absentIds } },
        data: { status: 'NO_SHOW' },
      });
      await voidUnpaidInvoices(tx, absentIds);
      await recordAudit(tx, {
        actorId: null,
        branchId: session.branchId,
        action: 'SESSION_CLOSED_AUTOMATICALLY',
        entity: 'SESSION',
        entityId: sessionId,
        after: { noShows: absentIds.length },
      });
    });
    ctx.realtime.changed(sessionRoom(sessionId));
  }
}
