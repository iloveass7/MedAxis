import type { Logger } from 'pino';
import type { Env } from '../config/env.js';
import type { Database } from './prisma.js';
import type { Realtime } from './realtime.js';

/** Everything a module needs, passed in so tests can replace any part. */
export interface AppContext {
  db: Database;
  logger: Logger;
  env: Env;
  realtime: Realtime;
  /** Off in most tests, which sign in far more often than a person would. */
  rateLimits: boolean;
}
