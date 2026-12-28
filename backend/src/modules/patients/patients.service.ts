import type { AppContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import type { Transaction } from '../../lib/prisma.js';
import type { Actor } from '../../middleware/authenticate.js';
import { recordAudit } from '../audit/audit.service.js';

export async function nextPatientCode(tx: Transaction): Promise<string> {
  const [row] = await tx.$queryRaw<{ code: bigint }[]>`SELECT nextval('patient_code_seq') AS code`;
  return `PT-${row!.code}`;
}

/** What the desk of any branch may see. Visits, reports and bills are not part of it. */
export const basicPatientFields = {
  id: true,
  patientCode: true,
  name: true,
  phone: true,
  dateOfBirth: true,
  gender: true,
  email: true,
} as const;

interface WalkIn {
  name: string;
  phone: string;
  dateOfBirth: Date;
  email: string | null;
}

export async function registerWalkIn({ db }: AppContext, actor: Actor, input: WalkIn) {
  return db.$transaction(async (tx) => {
    // Two desks registering the same phone number wait for each other.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${input.phone}))`;
    const existing = await tx.patient.findFirst({
      where: {
        phone: input.phone,
        dateOfBirth: input.dateOfBirth,
        name: { equals: input.name, mode: 'insensitive' },
      },
    });
    if (existing) {
      throw new AppError(
        409,
        'PATIENT_EXISTS',
        `This patient is already registered as ${existing.patientCode}.`,
      );
    }
    const patient = await tx.patient.create({
      data: { ...input, patientCode: await nextPatientCode(tx) },
      select: basicPatientFields,
    });
    await recordAudit(tx, {
      actorId: actor.userId,
      branchId: actor.branch?.id,
      action: 'WALK_IN_REGISTERED',
      entity: 'PATIENT',
      entityId: patient.id,
    });
    return patient;
  });
}
