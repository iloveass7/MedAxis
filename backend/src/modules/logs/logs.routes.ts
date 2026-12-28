import { Router } from 'express';
import { z } from 'zod';
import type { Prisma, Role } from '../../generated/prisma/client.js';
import type { AppContext } from '../../lib/context.js';
import { DAY_MS, dhakaTime } from '../../lib/dhaka-time.js';
import { pageQuery } from '../../lib/validation.js';
import { actorOf, requireRole, type Actor } from '../../middleware/authenticate.js';
import { describeRecords } from '../audit/audit.references.js';

const sessionActions = [
  'SESSION_PUBLISHED',
  'SESSION_DELAYED',
  'SESSION_CANCELLED',
  'SESSION_FINISHED',
  'SESSION_CLOSED_AUTOMATICALLY',
];
const queueActions = [
  'APPOINTMENT_BOOKED',
  'APPOINTMENT_CANCELLED',
  'PATIENT_CHECKED_IN',
  'PATIENT_CALLED',
  'PATIENT_SKIPPED',
  'PATIENT_REJOINED',
  'PATIENT_NO_SHOW',
  'CONSULTATION_COMPLETED',
];
const moneyActions = ['PAYMENT_RECORDED', 'REFUND_ISSUED', 'DISCOUNT_SET'];
const labActions = [
  'LAB_ORDER_CREATED',
  'LAB_COLLECT',
  'LAB_START',
  'LAB_REJECT_SAMPLE',
  'LAB_ENTER_RESULT',
  'LAB_RETURN',
  'LAB_APPROVE',
  'LAB_CORRECT',
  'LAB_DELIVER',
  'REPORT_VIEWED',
];

/** What each department needs to follow. It never sees the actions of another. */
const departments: Partial<Record<Role, { name: string; actions: string[] }>> = {
  DOCTOR: { name: 'My sessions', actions: [...sessionActions, ...queueActions] },
  RECEPTIONIST: {
    name: 'Reception',
    actions: [
      ...sessionActions,
      ...queueActions,
      'WALK_IN_REGISTERED',
      'PATIENT_PHONED',
      'LAB_ORDER_CREATED',
      'LAB_DELIVER',
      'PAYMENT_RECORDED',
      'DISCOUNT_SET',
      'DOCTOR_PROFILE_UPDATED',
    ],
  },
  LAB_TECHNICIAN: { name: 'Laboratory', actions: labActions },
  PATHOLOGIST: { name: 'Laboratory', actions: labActions },
  FINANCE: { name: 'Finance', actions: moneyActions },
};

const listQuery = pageQuery.extend({
  action: z.string().max(60).optional(),
  person: z.string().trim().max(100).optional(),
  date: z.iso.date().optional(),
});

/** A doctor follows their own sessions at every branch. Everyone else follows one branch. */
async function scopeFor({ db }: AppContext, actor: Actor): Promise<Prisma.AuditLogWhereInput> {
  if (actor.role !== 'DOCTOR') {
    return { branchId: actor.branch?.id ?? '00000000-0000-0000-0000-000000000000' };
  }
  const sessions = await db.session.findMany({
    where: { doctorId: actor.doctorId! },
    select: { id: true, appointments: { select: { id: true } } },
  });
  return {
    OR: [
      { entity: 'SESSION', entityId: { in: sessions.map(({ id }) => id) } },
      {
        entity: 'APPOINTMENT',
        entityId: { in: sessions.flatMap((row) => row.appointments.map(({ id }) => id)) },
      },
    ],
  };
}

export function logRoutes(ctx: AppContext): Router {
  const { db } = ctx;
  const router = Router();
  const roles = Object.keys(departments) as Role[];

  router.get('/', requireRole(...roles), async (req, res) => {
    const actor = actorOf(req);
    const { page, pageSize, action, person, date } = listQuery.parse(req.query);
    const department = departments[actor.role]!;
    const start = date && dhakaTime(date);
    const where: Prisma.AuditLogWhereInput = {
      AND: [
        await scopeFor(ctx, actor),
        { action: { in: department.actions } },
        action ? { action } : {},
        start ? { createdAt: { gte: start, lt: new Date(start.getTime() + DAY_MS) } } : {},
        person
          ? { actor: { staffProfile: { name: { contains: person, mode: 'insensitive' } } } }
          : {},
      ],
    };
    const [total, rows] = await Promise.all([
      db.auditLog.count({ where }),
      db.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          action: true,
          entity: true,
          entityId: true,
          reason: true,
          createdAt: true,
          actor: { select: { role: true, staffProfile: { select: { name: true } } } },
        },
      }),
    ]);
    const describe = await describeRecords(db, rows);

    res.json({
      department: department.name,
      actions: department.actions,
      total,
      page,
      pageSize,
      items: rows.map(({ actor: who, entity, entityId, ...row }) => ({
        ...row,
        record: describe({ entity, entityId }),
        // Patients are not named here. The laboratory, for one, must not learn who they are.
        actor: who && {
          name: who.staffProfile?.name ?? 'Patient',
          role: who.role,
        },
      })),
    });
  });

  return router;
}
