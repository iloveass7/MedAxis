import { Router } from 'express';
import { z } from 'zod';
import { UserStatus } from '../../generated/prisma/client.js';
import type { AppContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { emailSchema, idParams, idSchema, nameSchema, reasonSchema } from '../../lib/validation.js';
import { actorOf, requireRole } from '../../middleware/authenticate.js';
import { inviteAdmin } from '../auth/account-links.service.js';
import { decideOnStaff, setAssistedDoctors, setDepartmentHead } from './staff.service.js';

const decisionSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.enum(['APPROVE', 'REACTIVATE']), reason: reasonSchema.optional() }),
  z.object({ decision: z.enum(['REJECT', 'SUSPEND']), reason: reasonSchema }),
]);

export function staffRoutes(ctx: AppContext): Router {
  const { db } = ctx;
  const router = Router();
  router.use(requireRole('ADMIN'));

  router.get('/', async (req, res) => {
    const { status } = z.object({ status: z.enum(UserStatus).optional() }).parse(req.query);
    const staff = await db.staffProfile.findMany({
      where: { user: { status } },
      orderBy: { name: 'asc' },
      include: {
        user: { select: { email: true, role: true, status: true, createdAt: true } },
        branch: { select: { id: true, name: true } },
        department: { select: { name: true } },
        doctor: { select: { id: true, bmdcNumber: true, specialty: true } },
        assists: { select: { doctorId: true } },
        credentials: { select: { id: true, fileName: true, status: true } },
      },
    });
    res.json(
      staff.map(({ user, department, assists, userId: _userId, ...profile }) => ({
        ...profile,
        ...user,
        department: department?.name ?? null,
        assistedDoctorIds: assists.map((assist) => assist.doctorId),
      })),
    );
  });

  router.post('/admins', async (req, res) => {
    const data = z.object({ name: nameSchema, email: emailSchema }).parse(req.body);
    await inviteAdmin(ctx, actorOf(req), data);
    res.status(201).end();
  });

  router.get('/credentials/:id', async (req, res) => {
    const { id } = idParams.parse(req.params);
    const credential = await db.credential.findUnique({ where: { id } });
    if (!credential) throw new AppError(404, 'NOT_FOUND', 'This certificate does not exist.');
    // The uploader is not trusted yet, so the file may not run anything in the browser.
    res
      .type(credential.mimeType)
      .set('Content-Security-Policy', "default-src 'none'; sandbox")
      .set('Cache-Control', 'no-store')
      .send(Buffer.from(credential.file));
  });

  router.post('/:id/decision', async (req, res) => {
    const { id } = idParams.parse(req.params);
    const { decision, reason } = decisionSchema.parse(req.body);
    await decideOnStaff(ctx, actorOf(req), id, decision, reason);
    res.status(204).end();
  });

  router.put('/:id/department-head', async (req, res) => {
    const { id } = idParams.parse(req.params);
    const { isDeptHead } = z.object({ isDeptHead: z.boolean() }).parse(req.body);
    await setDepartmentHead(ctx, actorOf(req), id, isDeptHead);
    res.status(204).end();
  });

  router.put('/:id/assisted-doctors', async (req, res) => {
    const { id } = idParams.parse(req.params);
    const { doctorIds } = z.object({ doctorIds: z.array(idSchema).max(50) }).parse(req.body);
    await setAssistedDoctors(ctx, actorOf(req), id, [...new Set(doctorIds)]);
    res.status(204).end();
  });

  return router;
}
