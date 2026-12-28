import type { Transaction } from '../../lib/prisma.js';
import { DAY_MS } from '../../lib/dhaka-time.js';

const FOLLOW_UP_DAYS = 30;

/**
 * A doctor may read the reports of patients in their care: from check-in until 30 days after
 * the session. Booking alone is not enough, and nor is having seen the patient long ago.
 */
export async function isPatientOfDoctor(
  tx: Transaction,
  doctorId: string | null,
  patientId: string,
): Promise<boolean> {
  if (!doctorId) return false;
  const visit = await tx.appointment.findFirst({
    where: {
      patientId,
      status: { in: ['CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED'] },
      session: { doctorId, startsAt: { gt: new Date(Date.now() - FOLLOW_UP_DAYS * DAY_MS) } },
    },
    select: { id: true },
  });
  return visit !== null;
}
