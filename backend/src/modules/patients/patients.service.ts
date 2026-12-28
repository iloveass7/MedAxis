import type { Transaction } from '../../lib/prisma.js';

export async function nextPatientCode(tx: Transaction): Promise<string> {
  const [row] = await tx.$queryRaw<{ code: bigint }[]>`SELECT nextval('patient_code_seq') AS code`;
  return `PT-${row!.code}`;
}
