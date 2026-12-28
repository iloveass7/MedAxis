import type { Prisma } from '../../generated/prisma/client.js';
import type { Transaction } from '../../lib/prisma.js';

export interface AuditEntry {
  /** Empty when a background job made the change. */
  actorId: string | null;
  branchId?: string | null;
  action: string;
  entity: string;
  entityId: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
  reason?: string;
}

/** Call inside the same transaction as the change, so neither is saved without the other. */
export async function recordAudit(tx: Transaction, entry: AuditEntry): Promise<void> {
  await tx.auditLog.create({ data: entry });
}
