import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';

export type Database = PrismaClient;
export type Transaction = Prisma.TransactionClient;

export function createDatabase(connectionString: string): Database {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
    // Bookings for one session wait for each other, so allow a short line to form.
    transactionOptions: { maxWait: 10_000, timeout: 15_000 },
  });
}

export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/**
 * Prisma sends times without a zone and expects the database to read them as UTC. A migration
 * sets this. Starting with another zone would save every time wrongly, so it is refused.
 */
export async function assertUtc(db: Database): Promise<void> {
  const [row] = await db.$queryRaw<{ offset: number }[]>`
    SELECT extract(timezone FROM now())::int AS offset`;
  if (row!.offset !== 0) {
    throw new Error('The database must use the UTC time zone. Run the migrations and reconnect.');
  }
}
