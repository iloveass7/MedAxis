import { execSync } from 'node:child_process';
import { testDatabaseUrl } from './test-database.js';

export default function setup() {
  const url = testDatabaseUrl();
  execSync('npx prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: url, DIRECT_DATABASE_URL: url },
    stdio: 'pipe',
  });
}
