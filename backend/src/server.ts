import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createLogger } from './lib/logger.js';
import type { AppContext } from './lib/context.js';
import { createDatabase } from './lib/prisma.js';
import { seedDemo } from './seed/demo.js';

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL);
const db = createDatabase(env.DATABASE_URL);
const ctx: AppContext = { db, logger, env, rateLimits: true };

if (env.DEMO_DATA) await seedDemo(ctx);

const server = createApp(ctx).listen(env.PORT, (error) => {
  if (error) {
    logger.fatal({ err: error }, 'API could not start');
    process.exit(1);
  }
  logger.info({ port: env.PORT }, 'API started');
});

let stopping = false;
function shutDown(signal: string) {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, 'API stopping');
  // Finish open requests first, but do not wait forever.
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(() => {
    void db.$disconnect().finally(() => process.exit(0));
  });
}
process.on('SIGTERM', () => shutDown('SIGTERM'));
process.on('SIGINT', () => shutDown('SIGINT'));
