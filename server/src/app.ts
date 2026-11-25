import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import type { Env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errors.js';
import { createRateLimiter } from './middleware/rate-limit.js';
import { healthRoutes } from './modules/health/routes.js';

export interface AppDependencies {
  env: Env;
  logger: Logger;
  isDatabaseUp: () => boolean;
}

export function createApp({ env, logger, isDatabaseUp }: AppDependencies): Express {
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

  // Not rate limited: hosting health checks and the keep-alive pinger call it often.
  app.use('/health', healthRoutes(isDatabaseUp));

  app.use(
    '/api',
    createRateLimiter({ windowMs: env.RATE_LIMIT_WINDOW_MS, limit: env.RATE_LIMIT_MAX }),
  );
  app.use(express.json({ limit: '100kb' }));

  // Feature routers are mounted here under /api/v1, starting with auth.

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
