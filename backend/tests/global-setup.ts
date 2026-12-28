import { execSync } from 'node:child_process';
import { createTestDatabase, testDatabaseUrl } from './test-database.js';

/** Starts every run with an empty database. `testDatabaseUrl` refuses any that is not for tests. */
export default async function setup() {
  const url = testDatabaseUrl();
  const db = createTestDatabase();
  await db.$executeRaw`DROP SCHEMA IF EXISTS public CASCADE`;
  await db.$executeRaw`CREATE SCHEMA public`;
  await db.$disconnect();
  execSync('npx prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: url, DIRECT_DATABASE_URL: url },
    stdio: 'pipe',
  });
}
