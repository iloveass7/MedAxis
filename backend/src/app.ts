import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { AppContext } from './lib/context.js';
import { requestLogger } from './lib/logger.js';
import { authenticate } from './middleware/authenticate.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { auditRoutes } from './modules/audit/audit.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { billingRoutes } from './modules/billing/billing.routes.js';
import { branchRoutes } from './modules/branches/branches.routes.js';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes.js';
import { doctorRoutes } from './modules/doctors/doctors.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { labRoutes } from './modules/lab/lab.routes.js';
import { notificationRoutes } from './modules/notifications/notifications.routes.js';
import { patientRoutes } from './modules/patients/patients.routes.js';
import { appointmentRoutes, sessionQueueRoutes } from './modules/queue/queue.routes.js';
import { appointmentReviewRoutes, doctorReviewRoutes } from './modules/reviews/reviews.routes.js';
import { sessionRoutes } from './modules/sessions/sessions.routes.js';
import { staffRoutes } from './modules/staff/staff.routes.js';

const smallJson = express.json({ limit: '100kb' });

export function createApp(ctx: AppContext): Express {
  const app = express();
  app.set('trust proxy', ctx.env.TRUST_PROXY_HOPS);

  app.use(requestLogger(ctx.logger));
  app.use(helmet());
  app.use('/api/health', healthRoutes(ctx.db));

  // Staff sign-up carries a certificate, so that route reads its own larger body.
  app.use((req, res, next) =>
    req.path === '/api/auth/signup/staff' ? next() : smallJson(req, res, next),
  );
  app.use(cookieParser());
  app.use(authenticate(ctx));

  app.use('/api/auth', authRoutes(ctx));
  app.use('/api/patients', patientRoutes(ctx));
  app.use('/api/branches', branchRoutes(ctx));
  app.use('/api/staff', staffRoutes(ctx));
  app.use('/api/doctors', doctorRoutes(ctx), doctorReviewRoutes(ctx));
  app.use('/api/sessions', sessionRoutes(ctx), sessionQueueRoutes(ctx));
  app.use('/api/appointments', appointmentRoutes(ctx), appointmentReviewRoutes(ctx));
  app.use('/api/dashboard', dashboardRoutes(ctx));
  app.use('/api/billing', billingRoutes(ctx));
  app.use('/api/lab', labRoutes(ctx));
  app.use('/api/notifications', notificationRoutes(ctx));
  app.use('/api/audit-logs', auditRoutes(ctx));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
