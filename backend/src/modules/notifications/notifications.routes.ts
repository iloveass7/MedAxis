import { Router } from 'express';
import { z } from 'zod';
import { NotificationStatus } from '../../generated/prisma/client.js';
import type { AppContext } from '../../lib/context.js';
import { DAY_MS } from '../../lib/dhaka-time.js';
import { AppError } from '../../lib/errors.js';
import { branchRoom } from '../../lib/realtime.js';
import { idParams, pageQuery } from '../../lib/validation.js';
import { actorOf, requireRole } from '../../middleware/authenticate.js';
import { recordAudit } from '../audit/audit.service.js';

const PHONE_LIST_DAYS = 7;

export function notificationRoutes(ctx: AppContext): Router {
  const { db } = ctx;
  const router = Router();

  router.get('/', requireRole('ADMIN'), async (req, res) => {
    const { page, pageSize, status } = pageQuery
      .extend({ status: z.enum(NotificationStatus).optional() })
      .parse(req.query);
    const where = { status };
    const [total, items] = await Promise.all([
      db.notification.count({ where }),
      db.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          patient: { select: { name: true } },
          user: {
            select: {
              email: true,
              patient: { select: { name: true } },
              staffProfile: { select: { name: true } },
            },
          },
        },
      }),
    ]);
    // On a demo site this page stands in for everyone's inbox. With real email, an admin must
    // not be able to use someone else's sign-in link.
    const hideLinks = ctx.env.EMAIL_MODE !== 'simulated';
    res.json({
      total,
      page,
      pageSize,
      items: items.map(({ patient, user, body, ...item }) => ({
        ...item,
        body: hideLinks ? body.replace(/#[\w-]{20,}/g, '#(hidden)') : body,
        name: patient?.name ?? user?.staffProfile?.name ?? user?.patient?.name ?? user?.email ?? '',
      })),
    });
  });

  router.post('/:id/retry', requireRole('ADMIN'), async (req, res) => {
    const { id } = idParams.parse(req.params);
    const { count } = await db.notification.updateMany({
      where: { id, status: 'FAILED' },
      data: { status: 'PENDING', attempts: 0, sendAfter: new Date() },
    });
    if (count === 0) throw new AppError(409, 'NOT_FAILED', 'Only a failed email can be retried.');
    ctx.outbox.wake();
    res.status(204).end();
  });

  /** Patients whom an email about a changed session or a report could not reach. */
  router.get('/to-phone', requireRole('RECEPTIONIST'), async (req, res) => {
    const rows = await db.notification.findMany({
      where: {
        type: { in: ['SESSION_CANCELLED', 'SESSION_DELAYED', 'REPORT_READY'] },
        status: { in: ['NO_EMAIL', 'FAILED'] },
        phonedAt: null,
        createdAt: { gt: new Date(Date.now() - PHONE_LIST_DAYS * DAY_MS) },
        branchId: actorOf(req).branch?.id ?? '',
      },
      orderBy: { createdAt: 'asc' },
      include: {
        patient: { select: { name: true, phone: true, patientCode: true } },
        session: {
          select: {
            startsAt: true,
            doctor: { select: { staff: { select: { name: true } } } },
          },
        },
      },
    });
    res.json(
      rows.map(({ id, type, status, patient, session }) => ({
        id,
        type,
        status,
        patient: patient!,
        doctor: session?.doctor.staff.name ?? null,
        startsAt: session?.startsAt ?? null,
      })),
    );
  });

  router.post('/:id/phoned', requireRole('RECEPTIONIST'), async (req, res) => {
    const { id } = idParams.parse(req.params);
    const actor = actorOf(req);
    const branchId = actor.branch?.id ?? '';
    await db.$transaction(async (tx) => {
      const { count } = await tx.notification.updateMany({
        where: {
          id,
          phonedAt: null,
          status: { in: ['NO_EMAIL', 'FAILED'] },
          branchId,
        },
        data: { phonedAt: new Date(), phonedBy: actor.userId },
      });
      if (count === 0) {
        throw new AppError(409, 'ALREADY_PHONED', 'This patient was already phoned.');
      }
      await recordAudit(tx, {
        actorId: actor.userId,
        branchId,
        action: 'PATIENT_PHONED',
        entity: 'NOTIFICATION',
        entityId: id,
      });
    });
    ctx.realtime.changed(branchRoom(branchId));
    res.status(204).end();
  });

  return router;
}
