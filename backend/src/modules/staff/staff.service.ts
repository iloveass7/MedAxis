import type { UserStatus } from '../../generated/prisma/client.js';
import type { AppContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import type { Transaction } from '../../lib/prisma.js';
import type { Actor } from '../../middleware/authenticate.js';
import { recordAudit } from '../audit/audit.service.js';
import { messages } from '../notifications/notifications.messages.js';
import { queueAccountEmail } from '../notifications/notifications.service.js';
import { endAllSessions } from '../auth/auth.service.js';

type Decision = 'APPROVE' | 'REJECT' | 'SUSPEND' | 'REACTIVATE';

const decisions: Record<Decision, { from: UserStatus; to: UserStatus; action: string }> = {
  APPROVE: { from: 'PENDING', to: 'ACTIVE', action: 'STAFF_APPROVED' },
  REJECT: { from: 'PENDING', to: 'REJECTED', action: 'STAFF_REJECTED' },
  SUSPEND: { from: 'ACTIVE', to: 'SUSPENDED', action: 'STAFF_SUSPENDED' },
  REACTIVATE: { from: 'SUSPENDED', to: 'ACTIVE', action: 'STAFF_REACTIVATED' },
};

async function findStaff(tx: Transaction, staffId: string) {
  // Locked, so two admins cannot decide on the same person at once.
  await tx.$queryRaw`SELECT id FROM staff_profiles WHERE id = ${staffId}::uuid FOR UPDATE`;
  const staff = await tx.staffProfile.findUnique({
    where: { id: staffId },
    include: { user: true, doctor: true, assists: true },
  });
  if (!staff) throw new AppError(404, 'NOT_FOUND', 'This staff account does not exist.');
  return staff;
}

export async function decideOnStaff(
  ctx: AppContext,
  actor: Actor,
  staffId: string,
  decision: Decision,
  reason: string | undefined,
): Promise<void> {
  const { db, env, outbox, realtime } = ctx;
  const { from, to, action } = decisions[decision];
  const userId = await db.$transaction(async (tx) => {
    const staff = await findStaff(tx, staffId);
    if (staff.userId === actor.userId) {
      throw new AppError(400, 'OWN_ACCOUNT', 'You cannot change your own account status.');
    }
    if (staff.user.role === 'ADMIN') {
      // Two admins suspending each other at once must not leave nobody in charge.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261230)`;
      const self = await tx.user.findUniqueOrThrow({ where: { id: actor.userId } });
      if (self.status !== 'ACTIVE') {
        throw new AppError(401, 'SIGN_IN_REQUIRED', 'Please sign in to continue.');
      }
    }
    if (staff.user.status !== from) {
      throw new AppError(409, 'STATUS_CHANGED', 'This account was already updated. Please reload.');
    }

    await tx.user.update({ where: { id: staff.userId }, data: { status: to } });
    if (to === 'SUSPENDED') await endAllSessions(tx, staff.userId);
    if (from === 'PENDING') {
      await tx.credential.updateMany({
        where: { staffId, status: 'PENDING' },
        data: {
          status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
          reviewedBy: actor.userId,
        },
      });
      await queueAccountEmail(
        tx,
        staff.user,
        to === 'ACTIVE' ? 'ACCOUNT_APPROVED' : 'ACCOUNT_REJECTED',
        to === 'ACTIVE'
          ? messages.accountApproved(staff.name, `${env.WEB_ORIGIN}/login`)
          : messages.accountRejected(staff.name),
      );
    }
    await recordAudit(tx, {
      actorId: actor.userId,
      branchId: staff.branchId,
      action,
      entity: 'USER',
      entityId: staff.userId,
      before: { status: from },
      after: { status: to },
      reason,
    });
    return staff.userId;
  });
  outbox.wake();
  if (to === 'SUSPENDED') realtime.disconnectUser(userId);
}

/** Each department has one head per branch, so naming a new one replaces the old one. */
export async function setDepartmentHead(
  { db }: AppContext,
  actor: Actor,
  staffId: string,
  isDeptHead: boolean,
): Promise<void> {
  await db.$transaction(async (tx) => {
    const staff = await findStaff(tx, staffId);
    if (!staff.departmentId || !staff.branchId || staff.user.status !== 'ACTIVE') {
      throw new AppError(400, 'NO_DEPARTMENT', 'Only active department staff can be the head.');
    }
    // Locked, so two admins naming a head at once still leave only one.
    await tx.$queryRaw`SELECT id FROM departments WHERE id = ${staff.departmentId}::uuid FOR UPDATE`;
    if (isDeptHead) {
      await tx.staffProfile.updateMany({
        where: { departmentId: staff.departmentId, branchId: staff.branchId, isDeptHead: true },
        data: { isDeptHead: false },
      });
    }
    await tx.staffProfile.update({ where: { id: staffId }, data: { isDeptHead } });
    await recordAudit(tx, {
      actorId: actor.userId,
      branchId: staff.branchId,
      action: isDeptHead ? 'DEPARTMENT_HEAD_SET' : 'DEPARTMENT_HEAD_REMOVED',
      entity: 'USER',
      entityId: staff.userId,
    });
  });
}

export async function setAssistedDoctors(
  { db }: AppContext,
  actor: Actor,
  staffId: string,
  doctorIds: string[],
): Promise<void> {
  await db.$transaction(async (tx) => {
    const staff = await findStaff(tx, staffId);
    if (staff.user.role !== 'RECEPTIONIST') {
      throw new AppError(400, 'NOT_RECEPTIONIST', 'Only receptionists can be assigned to doctors.');
    }
    const known = await tx.doctor.count({ where: { id: { in: doctorIds } } });
    if (known !== doctorIds.length) {
      throw new AppError(400, 'UNKNOWN_DOCTOR', 'One of these doctors does not exist.');
    }
    await tx.doctorAssistant.deleteMany({ where: { staffId } });
    await tx.doctorAssistant.createMany({
      data: doctorIds.map((doctorId) => ({ doctorId, staffId })),
    });
    await recordAudit(tx, {
      actorId: actor.userId,
      branchId: staff.branchId,
      action: 'ASSISTED_DOCTORS_SET',
      entity: 'USER',
      entityId: staff.userId,
      before: { doctorIds: staff.assists.map((assist) => assist.doctorId) },
      after: { doctorIds },
    });
  });
}
