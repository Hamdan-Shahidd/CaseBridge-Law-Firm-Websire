import {
  createPracticeAreaSchema,
  idParamsSchema,
  paginationQuerySchema,
  slugParamsSchema,
  updatePracticeAreaSchema,
} from '@casebridge/shared';
import { route, type RouteDefinition } from '../../http/routes.js';
import { validate } from '../../middleware/validate.js';
import { createPracticeAreaController } from './controller.js';
import { createPracticeAreaService } from './service.js';

export function practiceAreaRoutes(): RouteDefinition[] {
  const controller = createPracticeAreaController(createPracticeAreaService());
  const publicBase = '/api/v1/public/practice-areas';
  const base = '/api/v1/admin/practice-areas';
  const anyone = { public: true } as const;
  const admin = { permission: 'admin.content' } as const;

  return [
    route(
      'get',
      publicBase,
      anyone,
      validate({ query: paginationQuerySchema }),
      controller.listPublic,
    ),
    route(
      'get',
      `${publicBase}/:slug`,
      anyone,
      validate({ params: slugParamsSchema }),
      controller.getPublic,
    ),
    route('get', base, admin, validate({ query: paginationQuerySchema }), controller.listAdmin),
    route('post', base, admin, validate({ body: createPracticeAreaSchema }), controller.create),
    route(
      'patch',
      `${base}/:id`,
      admin,
      validate({ params: idParamsSchema, body: updatePracticeAreaSchema }),
      controller.update,
    ),
    route(
      'post',
      `${base}/:id/deactivate`,
      admin,
      validate({ params: idParamsSchema }),
      controller.deactivate,
    ),
    route(
      'post',
      `${base}/:id/reactivate`,
      admin,
      validate({ params: idParamsSchema }),
      controller.reactivate,
    ),
  ];
}
