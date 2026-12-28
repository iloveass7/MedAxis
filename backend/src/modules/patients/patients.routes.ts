import { Router } from 'express';
import { z } from 'zod';
import { Gender } from '../../generated/prisma/client.js';
import type { AppContext } from '../../lib/context.js';
import { dateOfBirthSchema, nameSchema, phoneSchema } from '../../lib/validation.js';
import { actorOf, requireRole } from '../../middleware/authenticate.js';
import { recordAudit } from '../audit/audit.service.js';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);

const profileSchema = z.object({
  name: nameSchema,
  phone: phoneSchema,
  dateOfBirth: dateOfBirthSchema,
  gender: z.enum(Gender).nullable(),
  bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-']).nullable(),
  address: optionalText(300),
  emergencyContact: optionalText(150),
  allergies: z.array(z.string().trim().min(1).max(60)).max(30),
  chronicConditions: optionalText(1000),
  medications: optionalText(1000),
});

export function patientRoutes({ db }: AppContext): Router {
  const router = Router();

  router.get('/me', requireRole('PATIENT'), async (req, res) => {
    res.json(await db.patient.findUniqueOrThrow({ where: { id: actorOf(req).patientId! } }));
  });

  router.put('/me', requireRole('PATIENT'), async (req, res) => {
    const actor = actorOf(req);
    const data = profileSchema.parse(req.body);
    const patient = await db.$transaction(async (tx) => {
      const before = await tx.patient.findUniqueOrThrow({ where: { id: actor.patientId! } });
      const after = await tx.patient.update({ where: { id: before.id }, data });
      const changedFields = (Object.keys(data) as (keyof typeof data)[]).filter(
        (key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]),
      );
      // Names the changed fields only. The audit log is not a second copy of medical notes.
      await recordAudit(tx, {
        actorId: actor.userId,
        action: 'PATIENT_PROFILE_UPDATED',
        entity: 'PATIENT',
        entityId: after.id,
        after: { changedFields },
      });
      return after;
    });
    res.json(patient);
  });

  return router;
}
