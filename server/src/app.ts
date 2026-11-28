import { randomUUID } from 'node:crypto';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import type { Env } from './config/env.js';
import { mountRoutes } from './http/routes.js';
import { createJobsTrigger } from './jobs/trigger.js';
import { createRequireAuth } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errors.js';
import { requireTrustedOrigin } from './middleware/origin.js';
import { createRateLimiter } from './middleware/rate-limit.js';
import { articleRoutes } from './modules/articles/routes.js';
import { authRoutes } from './modules/auth/routes.js';
import { availabilityRoutes } from './modules/availability/routes.js';
import { bookingRoutes } from './modules/bookings/routes.js';
import { enquiryRoutes } from './modules/enquiries/routes.js';
import { healthRoutes } from './modules/health/routes.js';
import { intakeRoutes } from './modules/intakes/routes.js';
import { lawyerRoutes } from './modules/lawyers/routes.js';
import type { Notifier } from './modules/notify/notifier.js';
import { practiceAreaRoutes } from './modules/practice-areas/routes.js';
import { adminUserRoutes } from './modules/users/routes.js';

export interface AppDependencies {
  env: Env;
  logger: Logger;
  notifier: Notifier;
  isDatabaseUp: () => boolean;
}

export function createApp({ env, logger, notifier, isDatabaseUp }: AppDependencies): Express {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(
    pinoHttp({
      logger,
      genReqId: () => randomUUID(),
      // Log no headers or query strings: they can carry cookies, signed-link tokens and names.
      serializers: {
        req: (req: { id: unknown; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          path: req.url.split('?')[0],
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    }),
  );
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGINS, credentials: true }));
  app.use(cookieParser());

  // Not rate limited: hosting health checks and the keep-alive pinger call it often.
  app.use('/health', healthRoutes(isDatabaseUp));

  // Outside /api: a scheduler sends no browser Origin, and proves itself with a secret instead.
  app.post('/internal/jobs/run', createJobsTrigger({ env, notifier }));

  app.use(
    '/api',
    createRateLimiter({ windowMs: env.RATE_LIMIT_WINDOW_MS, limit: env.RATE_LIMIT_MAX }),
  );
  app.use('/api', requireTrustedOrigin(env.CORS_ORIGINS));
  app.use(express.json({ limit: '100kb' }));

  mountRoutes(
    app,
    [
      ...authRoutes({ env, notifier }),
      ...adminUserRoutes({ env, notifier }),
      ...practiceAreaRoutes(),
      ...lawyerRoutes(),
      ...articleRoutes(),
      ...enquiryRoutes(env),
      ...availabilityRoutes(),
      ...bookingRoutes({ env, notifier }),
      ...intakeRoutes({ env, notifier }),
    ],
    createRequireAuth(env),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
