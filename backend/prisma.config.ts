import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: {
    // `prisma generate` runs in CI and at build time without a database.
    url: process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL || '',
  },
});
