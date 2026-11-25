import type { ApiSuccessBody, Health } from '@casebridge/shared';
import { Router } from 'express';
import { AppError } from '../../middleware/errors.js';

export function healthRoutes(isDatabaseUp: () => boolean): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    if (!isDatabaseUp()) {
      throw new AppError(503, 'DATABASE_UNAVAILABLE', 'The database is not reachable');
    }

    const body: ApiSuccessBody<Health> = {
      data: {
        status: 'ok',
        service: 'api',
        uptimeSeconds: Math.round(process.uptime()),
        database: 'up',
      },
    };
    res.set('Cache-Control', 'no-store').json(body);
  });

  return router;
}
