import type { Session } from '../../generated/prisma/client.js';
import { AppError } from '../../lib/errors.js';
import type { Transaction } from '../../lib/prisma.js';
import type { Actor } from '../../middleware/authenticate.js';

type SessionOwner = Pick<Session, 'doctorId' | 'branchId'>;

/** The doctor, or a receptionist of the same branch who is assigned to that doctor. */
export function canManageSession(actor: Actor, session: SessionOwner): boolean {
  if (actor.role === 'DOCTOR') return actor.doctorId === session.doctorId;
  return (
    actor.role === 'RECEPTIONIST' &&
    actor.branch?.id === session.branchId &&
    actor.assistedDoctorIds.includes(session.doctorId)
  );
}

/** Any receptionist of the branch may book patients and check them in. */
export function worksAtDesk(actor: Actor, session: SessionOwner): boolean {
  return actor.role === 'RECEPTIONIST' && actor.branch?.id === session.branchId;
}

export function canViewSession(actor: Actor, session: SessionOwner): boolean {
  return actor.role === 'ADMIN' || canManageSession(actor, session) || worksAtDesk(actor, session);
}

export const sessionNotFound = () => new AppError(404, 'NOT_FOUND', 'This session does not exist.');

/**
 * Every change to a session or its appointments starts here. The lock makes booking,
 * cancelling and calling patients happen one at a time for each session.
 */
export async function lockSession(tx: Transaction, sessionId: string): Promise<Session> {
  await tx.$queryRaw`SELECT id FROM sessions WHERE id = ${sessionId}::uuid FOR UPDATE`;
  const session = await tx.session.findUnique({ where: { id: sessionId } });
  if (!session) throw sessionNotFound();
  return session;
}

const sessionEnded = () => new AppError(409, 'SESSION_ENDED', 'This session has ended.');

/** The queue may run past the planned end, because doctors do. */
export function assertOpen(session: Session): void {
  if (session.status === 'CANCELLED') {
    throw new AppError(409, 'SESSION_CANCELLED', 'This session was cancelled.');
  }
  if (session.status === 'COMPLETED') throw sessionEnded();
}

export function assertBookable(session: Session): void {
  assertOpen(session);
  if (session.endsAt <= new Date()) throw sessionEnded();
}
