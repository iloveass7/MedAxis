import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { isUniqueViolation } from '../../lib/prisma.js';
import { idParams } from '../../lib/validation.js';
import { actorOf, requireRole } from '../../middleware/authenticate.js';
import { recordAudit } from '../audit/audit.service.js';
import { appointmentNotFound, findAppointment } from '../booking/booking.service.js';

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .transform((value) => value || null),
});

/** One review for each completed visit. Mounted under /appointments. */
export function appointmentReviewRoutes(ctx: AppContext): Router {
  const router = Router();
  router.post('/:id/review', requireRole('PATIENT'), async (req, res) => {
    const { id } = idParams.parse(req.params);
    const actor = actorOf(req);
    const data = reviewSchema.parse(req.body);
    const appointment = await findAppointment(ctx, id);
    if (appointment.patientId !== actor.patientId) throw appointmentNotFound();
    if (appointment.status !== 'COMPLETED') {
      throw new AppError(409, 'NOT_COMPLETED', 'You can review a visit once it is completed.');
    }
    try {
      await ctx.db.$transaction(async (tx) => {
        const review = await tx.review.create({ data: { ...data, appointmentId: id } });
        await recordAudit(tx, {
          actorId: actor.userId,
          action: 'REVIEW_WRITTEN',
          entity: 'REVIEW',
          entityId: review.id,
          after: { rating: data.rating },
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError(409, 'ALREADY_REVIEWED', 'You have already reviewed this visit.');
      }
      throw error;
    }
    res.status(201).end();
  });
  return router;
}

/** Public, so it never says who wrote a review. Mounted under /doctors. */
export function doctorReviewRoutes({ db }: AppContext): Router {
  const router = Router();
  router.get('/:id/reviews', async (req, res) => {
    const { id } = idParams.parse(req.params);
    const reviews = await db.review.findMany({
      where: { appointment: { session: { doctorId: id } } },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, rating: true, comment: true, createdAt: true },
    });
    res.json(reviews);
  });
  return router;
}
