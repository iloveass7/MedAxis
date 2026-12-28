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
