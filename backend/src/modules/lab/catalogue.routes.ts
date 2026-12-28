import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { isUniqueViolation } from '../../lib/prisma.js';
import { idParams } from '../../lib/validation.js';
import { actorOf, requireRole } from '../../middleware/authenticate.js';
import { recordAudit } from '../audit/audit.service.js';
import { fieldSchema, readFields } from './lab.rules.js';

const testSchema = z.object({
  name: z.string().trim().min(2).max(100),
  pricePaisa: z.number().int().min(0).max(100_000_000),
  isActive: z.boolean(),
  fields: z
    .array(
      fieldSchema
        .extend({
          key: z.string().regex(/^[a-z][a-z0-9_]{0,40}$/),
          label: z.string().trim().min(1).max(60),
          unit: z.string().trim().max(20),
        })
        .refine(({ min, max }) => min === null || max === null || min <= max, {
          path: ['max'],
          message: 'The highest normal value must not be below the lowest.',
        }),
    )
    .min(1, 'Add at least one result.')
    .max(30)
    .refine((fields) => new Set(fields.map(({ key }) => key)).size === fields.length, {
      message: 'Two results have the same name.',
    }),
});

const nameTaken = (error: unknown) =>
  isUniqueViolation(error)
    ? new AppError(409, 'NAME_TAKEN', 'Another test already has this name.')
    : error;

/**
 * The tests a branch can order. A test is switched off rather than deleted. Old reports and
 * invoices keep the ranges and prices they were made with.
 */
export function catalogueRoutes({ db }: AppContext): Router {
  const router = Router();
  const admin = requireRole('ADMIN');

  router.get('/catalogue', admin, async (_req, res) => {
    res.json(await db.labTest.findMany({ orderBy: { name: 'asc' } }));
  });

  router.post('/catalogue', admin, async (req, res) => {
    const data = testSchema.parse(req.body);
    const test = await db
      .$transaction(async (tx) => {
        const created = await tx.labTest.create({ data });
        await recordAudit(tx, {
          actorId: actorOf(req).userId,
          action: 'LAB_TEST_ADDED',
          entity: 'LAB_CATALOGUE',
          entityId: created.id,
          after: data,
        });
        return created;
      })
      .catch((error: unknown) => {
        throw nameTaken(error);
      });
    res.status(201).json(test);
  });

  router.put('/catalogue/:id', admin, async (req, res) => {
    const { id } = idParams.parse(req.params);
    const data = testSchema.parse(req.body);
    const test = await db
      .$transaction(async (tx) => {
        const before = await tx.labTest.findUnique({ where: { id } });
        if (!before) throw new AppError(404, 'NOT_FOUND', 'This test does not exist.');
        const { name, pricePaisa, isActive, fields } = before;
        await recordAudit(tx, {
          actorId: actorOf(req).userId,
          action: 'LAB_TEST_CHANGED',
          entity: 'LAB_CATALOGUE',
          entityId: id,
          before: { name, pricePaisa, isActive, fields: readFields(fields) },
          after: data,
        });
        return tx.labTest.update({ where: { id }, data });
      })
      .catch((error: unknown) => {
        throw nameTaken(error);
      });
    res.json(test);
  });

  return router;
}
