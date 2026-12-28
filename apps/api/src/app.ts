import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { requestLogger } from './lib/logger.js';
import type { Database } from './lib/prisma.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { healthRoutes } from './modules/health/health.routes.js';

export interface AppDependencies {
  db: Database;
  logger: Logger;
}

export function createApp({ db, logger }: AppDependencies): Express {
  const app = express();

  app.use(requestLogger(logger));
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/health', healthRoutes(db));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
