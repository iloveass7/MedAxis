import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { isUniqueViolation } from '../../lib/prisma.js';
import { idParams } from '../../lib/validation.js';
import { actorOf, requireRole } from '../../middleware/authenticate.js';
import { recordAudit } from '../audit/audit.service.js';

const branchSchema = z.object({
  name: z.string().trim().min(2).max(100),
  address: z.string().trim().max(300).nullable(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

const nameTaken = (error: unknown) =>
  isUniqueViolation(error)
    ? new AppError(409, 'NAME_TAKEN', 'Another branch already has this name.')
    : error;

export function branchRoutes({ db }: AppContext): Router {
  const router = Router();

  // Public: the sign-up form and doctor search need the list.
  router.get('/', async (_req, res) => {
    res.json(await db.branch.findMany({ orderBy: { name: 'asc' } }));
  });

  router.post('/', requireRole('ADMIN'), async (req, res) => {
    const data = branchSchema.parse(req.body);
    const branch = await db
      .$transaction(async (tx) => {
        const created = await tx.branch.create({ data });
        await recordAudit(tx, {
          actorId: actorOf(req).userId,
          branchId: created.id,
          action: 'BRANCH_CREATED',
          entity: 'BRANCH',
          entityId: created.id,
          after: data,
        });
        return created;
      })
      .catch((error: unknown) => {
        throw nameTaken(error);
      });
    res.status(201).json(branch);
  });

  router.put('/:id', requireRole('ADMIN'), async (req, res) => {
    const { id } = idParams.parse(req.params);
    const data = branchSchema.parse(req.body);
    const branch = await db
      .$transaction(async (tx) => {
        const before = await tx.branch.findUnique({ where: { id } });
        if (!before) throw new AppError(404, 'NOT_FOUND', 'This branch does not exist.');
        const { id: _id, ...oldValues } = before;
        await recordAudit(tx, {
          actorId: actorOf(req).userId,
          branchId: id,
          action: 'BRANCH_UPDATED',
          entity: 'BRANCH',
          entityId: id,
          before: oldValues,
          after: data,
        });
        return tx.branch.update({ where: { id }, data });
      })
      .catch((error: unknown) => {
        throw nameTaken(error);
      });
    res.json(branch);
  });

  return router;
}
