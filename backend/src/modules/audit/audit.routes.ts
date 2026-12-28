import { Router } from 'express';
import { z } from 'zod';
import { Role, type Prisma } from '../../generated/prisma/client.js';
import type { AppContext } from '../../lib/context.js';
import { idSchema, pageQuery } from '../../lib/validation.js';
import { describeRecords } from './audit.references.js';
import { requireRole } from '../../middleware/authenticate.js';

const listQuery = pageQuery.extend({
  search: z.string().trim().max(100).optional(),
  branchId: idSchema.optional(),
  role: z.enum(Role).optional(),
});

export function auditRoutes({ db }: AppContext): Router {
  const router = Router();

  router.get('/', requireRole('ADMIN'), async (req, res) => {
    const { page, pageSize, search, branchId, role } = listQuery.parse(req.query);
    const contains = { contains: search, mode: 'insensitive' as const };
    const where: Prisma.AuditLogWhereInput = {
      branchId,
      actor: role && { role },
      OR: search
        ? [
            { action: contains },
            { entity: contains },
            { reason: contains },
            { actor: { email: contains } },
            { actor: { staffProfile: { name: contains } } },
          ]
        : undefined,
    };

    const [total, rows] = await Promise.all([
      db.auditLog.count({ where }),
      db.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          branch: { select: { name: true } },
          actor: {
            select: {
              email: true,
              role: true,
              staffProfile: { select: { name: true } },
              patient: { select: { name: true } },
            },
          },
        },
      }),
    ]);

    const describe = await describeRecords(db, rows);

    res.json({
      total,
      page,
      pageSize,
      items: rows.map(({ actor, branch, ...row }) => ({
        ...row,
        record: describe(row),
        branch: branch?.name ?? null,
        actor: actor && {
          name: actor.staffProfile?.name ?? actor.patient?.name ?? actor.email,
          role: actor.role,
        },
      })),
    });
  });

  return router;
}
