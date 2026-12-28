import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../lib/context.js';
import { dhakaDay, dhakaTime } from '../../lib/dhaka-time.js';
import { AppError } from '../../lib/errors.js';
import { idParams, idSchema, reasonSchema } from '../../lib/validation.js';
import { actorOf, forbidden, requireRole } from '../../middleware/authenticate.js';
import { recordAudit } from '../audit/audit.service.js';
import { findAvailability } from '../booking/availability.js';
import { cancelSession, delaySession } from './session-changes.service.js';
import { canManageSession } from './sessions.access.js';

const createSchema = z
  .object({
    doctorId: idSchema,
    branchId: idSchema,
    room: z.string().trim().max(50).nullable(),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    slotMinutes: z.number().int().min(5).max(120),
    capacity: z.number().int().min(1).max(100),
  })
  .refine(({ startsAt }) => startsAt > new Date(), {
    path: ['startsAt'],
    message: 'The session must start in the future.',
  })
  .refine(({ startsAt, endsAt }) => dhakaDay(startsAt) === dhakaDay(endsAt) && endsAt > startsAt, {
    path: ['endsAt'],
    message: 'The session must end later on the same day.',
  })
  .refine(
    ({ startsAt, endsAt, slotMinutes, capacity }) =>
      capacity * slotMinutes * 60_000 <= endsAt.getTime() - startsAt.getTime(),
    { path: ['capacity'], message: 'There is not enough time for this many patients.' },
  );

/** PostgreSQL names the broken rule, and Prisma passes that text on. */
const isOverlap = (error: unknown) =>
  JSON.stringify(error, Object.getOwnPropertyNames(error)).includes('sessions_doctor_no_overlap');

export function sessionRoutes(ctx: AppContext): Router {
  const { db } = ctx;
  const router = Router();

  router.post('/', requireRole('DOCTOR', 'RECEPTIONIST'), async (req, res) => {
    const actor = actorOf(req);
    const data = createSchema.parse(req.body);
    if (!canManageSession(actor, data)) throw forbidden();
    try {
      const session = await db.$transaction(async (tx) => {
        const created = await tx.session.create({ data });
        await recordAudit(tx, {
          actorId: actor.userId,
          branchId: data.branchId,
          action: 'SESSION_PUBLISHED',
          entity: 'SESSION',
          entityId: created.id,
          after: {
            startsAt: data.startsAt.toISOString(),
            endsAt: data.endsAt.toISOString(),
            capacity: data.capacity,
          },
        });
        return created;
      });
      res.status(201).json(session);
    } catch (error) {
      if (isOverlap(error)) {
        throw new AppError(
          409,
          'DOCTOR_BUSY',
          'The doctor already has a session during this time, at this or another branch.',
        );
      }
      throw error;
    }
  });

  /** Today's and later sessions that this person works with. */
  router.get('/', requireRole('DOCTOR', 'RECEPTIONIST'), async (req, res) => {
    const actor = actorOf(req);
    const sessions = await db.session.findMany({
      where: {
        startsAt: { gte: dhakaTime(dhakaDay(new Date())) },
        ...(actor.role === 'DOCTOR'
          ? { doctorId: actor.doctorId! }
          : { branchId: actor.branch?.id ?? '' }),
      },
      orderBy: { startsAt: 'asc' },
      take: 200,
      include: {
        branch: { select: { name: true } },
        doctor: { select: { specialty: true, staff: { select: { name: true } } } },
        _count: { select: { appointments: { where: { status: { not: 'CANCELLED' } } } } },
      },
    });
    const availability = await findAvailability(
      db,
      sessions.map(({ id }) => id),
    );
    res.json(
      sessions.map(({ branch, doctor, _count, ...session }) => ({
        ...session,
        branch: branch.name,
        doctor: doctor.staff.name,
        specialty: doctor.specialty,
        booked: _count.appointments,
        ...availability.get(session.id),
        canManage: canManageSession(actor, session),
      })),
    );
  });

  router.post('/:id/cancel', requireRole('DOCTOR', 'RECEPTIONIST'), async (req, res) => {
    const { id } = idParams.parse(req.params);
    const { reason } = z.object({ reason: reasonSchema }).parse(req.body);
    res.json(await cancelSession(ctx, actorOf(req), id, reason));
  });

  router.post('/:id/delay', requireRole('DOCTOR', 'RECEPTIONIST'), async (req, res) => {
    const { id } = idParams.parse(req.params);
    const { delayMinutes, reason } = z
      .object({ delayMinutes: z.number().int().min(5).max(240), reason: reasonSchema })
      .parse(req.body);
    await delaySession(ctx, actorOf(req), id, delayMinutes, reason);
    res.status(204).end();
  });

  return router;
}
