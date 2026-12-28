import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../lib/context.js';
import { DAY_MS } from '../../lib/dhaka-time.js';
import { idSchema } from '../../lib/validation.js';
import { requireRole } from '../../middleware/authenticate.js';
import { readDashboard } from './dashboard.service.js';

const MAX_DAYS = 92;

const querySchema = z
  .object({ from: z.iso.date(), to: z.iso.date(), branchId: idSchema.optional() })
  .refine(({ from, to }) => from <= to, { path: ['to'], message: 'Choose a later end date.' })
  .refine(({ from, to }) => Date.parse(to) - Date.parse(from) < MAX_DAYS * DAY_MS, {
    path: ['to'],
    message: `Choose at most ${MAX_DAYS} days.`,
  });

export function dashboardRoutes({ db }: AppContext): Router {
  const router = Router();
  router.get('/', requireRole('ADMIN'), async (req, res) => {
    res.json(await readDashboard(db, querySchema.parse(req.query)));
  });
  return router;
}
