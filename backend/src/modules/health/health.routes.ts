import { Router } from 'express';
import { AppError } from '../../lib/errors.js';
import type { Database } from '../../lib/prisma.js';

export function healthRoutes(db: Database): Router {
  const router = Router();

  // The process is running. The host uses this, so a database problem does not restart the API.
  router.get('/', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // The API can serve requests, which needs the database.
  router.get('/ready', async (req, res) => {
    try {
      await db.$queryRaw`SELECT 1`;
    } catch (error) {
      req.log.error({ err: error }, 'Database is not reachable');
      throw new AppError(503, 'DATABASE_UNAVAILABLE', 'The service is starting. Please wait.');
    }
    res.json({ status: 'ready' });
  });

  return router;
}
