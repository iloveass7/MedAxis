import { Router } from 'express';
import { z } from 'zod';
import { Gender } from '../../generated/prisma/client.js';
import type { AppContext } from '../../lib/context.js';
import { dateOfBirthSchema, emailSchema, nameSchema, phoneSchema } from '../../lib/validation.js';
import { actorOf, requireRole } from '../../middleware/authenticate.js';
import { recordAudit } from '../audit/audit.service.js';
import { basicPatientFields, registerWalkIn } from './patients.service.js';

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

const walkInSchema = z.object({
  name: nameSchema,
  phone: phoneSchema,
  dateOfBirth: dateOfBirthSchema,
  email: emailSchema.nullable(),
});

const searchSchema = z.object({ search: z.string().trim().min(3).max(100) });

export function patientRoutes(ctx: AppContext): Router {
  const { db } = ctx;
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

  // Finds patients of every branch, so nobody has to register twice.
  router.get('/', requireRole('RECEPTIONIST'), async (req, res) => {
    const { search } = searchSchema.parse(req.query);
    const digits = search.replace(/[\s-]/g, '');
    const patients = await db.patient.findMany({
      where: {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { patientCode: { equals: search, mode: 'insensitive' } },
          ...(/^\d+$/.test(digits) ? [{ phone: { startsWith: digits } }] : []),
        ],
      },
      select: basicPatientFields,
      orderBy: { name: 'asc' },
      take: 20,
    });
    res.json(patients);
  });

  router.post('/', requireRole('RECEPTIONIST'), async (req, res) => {
    const patient = await registerWalkIn(ctx, actorOf(req), walkInSchema.parse(req.body));
    res.status(201).json(patient);
  });

  return router;
}
