import { createServer } from 'node:http';
import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import type { AppContext } from './lib/context.js';
import { DAY_MS } from './lib/dhaka-time.js';
import { createLogger } from './lib/logger.js';
import { assertUtc, createDatabase } from './lib/prisma.js';
import { noRealtime, startRealtime } from './lib/realtime.js';
import { createFirstAdmin } from './modules/auth/account-links.service.js';
import { createMailer } from './modules/notifications/mailer.js';
import { noOutbox, startOutbox } from './modules/notifications/outbox.js';
import { seedActivity } from './seed/demo-activity.js';
import { seedHistory } from './seed/demo-history.js';
import { seedDemo } from './seed/demo.js';

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL);
const db = createDatabase(env.DATABASE_URL);

const ctx: AppContext = {
  db,
  logger,
  env,
  realtime: noRealtime,
  mailer: createMailer(env),
  outbox: noOutbox,
  rateLimits: true,
};
const server = createServer(createApp(ctx));
// Attached last, because Socket.IO must handle its own requests before Express sees them.
ctx.realtime = startRealtime(server, db, env);

await assertUtc(db);

await createFirstAdmin(ctx);

if (env.DEMO_DATA) {
  await seedDemo(ctx);
  // Activity first: it checks that nothing has been booked yet.
  await seedActivity(ctx)
    .then(() => seedHistory(ctx))
    .catch((error: unknown) => {
      // Missing examples should not keep the site from starting.
      logger.error({ err: error }, 'Demo activity failed');
    });
  // Keeps a demo site that runs for days supplied with new sessions.
  setInterval(() => {
    seedDemo(ctx).catch((error: unknown) => logger.error({ err: error }, 'Demo data failed'));
  }, DAY_MS / 24).unref();
}

ctx.outbox = startOutbox(ctx);

server.on('error', (error) => {
  logger.fatal({ err: error }, 'API could not start');
  process.exit(1);
});
server.listen(env.PORT, () => logger.info({ port: env.PORT }, 'API started'));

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
  server.closeIdleConnections();
}
process.on('SIGTERM', () => shutDown('SIGTERM'));
process.on('SIGINT', () => shutDown('SIGINT'));
