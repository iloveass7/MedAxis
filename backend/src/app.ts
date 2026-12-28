import cookieParser from 'cookie-parser';
import express, { type Express, type Router } from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { createOpenApiDocument } from './docs/openapi.js';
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
import { catalogueRoutes } from './modules/lab/catalogue.routes.js';
import { labRoutes } from './modules/lab/lab.routes.js';
import { logRoutes } from './modules/logs/logs.routes.js';
import { notificationRoutes } from './modules/notifications/notifications.routes.js';
import { patientRoutes } from './modules/patients/patients.routes.js';
import { appointmentRoutes, sessionQueueRoutes } from './modules/queue/queue.routes.js';
import { appointmentReviewRoutes, doctorReviewRoutes } from './modules/reviews/reviews.routes.js';
import { sessionRoutes } from './modules/sessions/sessions.routes.js';
import { staffRoutes } from './modules/staff/staff.routes.js';

const smallJson = express.json({ limit: '100kb' });

/** Every router with its path. A test compares this list with the API documentation. */
export function apiRouters(ctx: AppContext): [path: string, router: Router][] {
  return [
    ['/auth', authRoutes(ctx)],
    ['/patients', patientRoutes(ctx)],
    ['/branches', branchRoutes(ctx)],
    ['/staff', staffRoutes(ctx)],
    ['/doctors', doctorRoutes(ctx)],
    ['/doctors', doctorReviewRoutes(ctx)],
    ['/sessions', sessionRoutes(ctx)],
    ['/sessions', sessionQueueRoutes(ctx)],
    ['/appointments', appointmentRoutes(ctx)],
    ['/appointments', appointmentReviewRoutes(ctx)],
    ['/dashboard', dashboardRoutes(ctx)],
    ['/billing', billingRoutes(ctx)],
    ['/lab', labRoutes(ctx)],
    ['/lab', catalogueRoutes(ctx)],
    ['/notifications', notificationRoutes(ctx)],
    ['/logs', logRoutes(ctx)],
    ['/audit-logs', auditRoutes(ctx)],
  ];
}

export function createApp(ctx: AppContext): Express {
  const app = express();
  app.set('trust proxy', ctx.env.TRUST_PROXY_HOPS);

  app.use(requestLogger(ctx.logger));
  app.use(helmet());
  app.use('/api/health', healthRoutes(ctx.db));

  const document = createOpenApiDocument();
  app.get('/api/openapi.json', (_req, res) => {
    res.json(document);
  });
  app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(document, { customSiteTitle: 'MedAxis API' }),
  );

  // Staff sign-up carries a certificate, so that route reads its own larger body.
  app.use((req, res, next) =>
    req.path === '/api/auth/signup/staff' ? next() : smallJson(req, res, next),
  );
  app.use(cookieParser());
  app.use(authenticate(ctx));

  for (const [path, router] of apiRouters(ctx)) app.use(`/api${path}`, router);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
