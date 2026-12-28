import 'dotenv/config';
import { createDatabase } from '../src/lib/prisma.js';

/** Refuses any database whose name does not end in "_test", so tests can never touch real data. */
export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('Set TEST_DATABASE_URL to run the tests.');
  if (!new URL(url).pathname.endsWith('_test')) {
    throw new Error('The TEST_DATABASE_URL database name must end in "_test".');
  }
  return url;
}

export const createTestDatabase = () => createDatabase(testDatabaseUrl());
