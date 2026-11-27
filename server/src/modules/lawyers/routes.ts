import {
  createLawyerProfileSchema,
  idParamsSchema,
  listPublicLawyersQuerySchema,
  paginationQuerySchema,
  slugParamsSchema,
  updateLawyerProfileSchema,
} from '@casebridge/shared';
import { route, type RouteDefinition } from '../../http/routes.js';
import { validate } from '../../middleware/validate.js';
import { createLawyerController } from './controller.js';
import { createLawyerService } from './service.js';

export function lawyerRoutes(): RouteDefinition[] {
  const controller = createLawyerController(createLawyerService());
  const publicBase = '/api/v1/public/lawyers';
  const base = '/api/v1/admin/lawyer-profiles';
  const anyone = { public: true } as const;
  const admin = { permission: 'admin.content' } as const;

  return [
    route(
      'get',
      publicBase,
      anyone,
      validate({ query: listPublicLawyersQuerySchema }),
      controller.listPublic,
    ),
    route('get', '/api/v1/public/lawyer-cities', anyone, controller.cities),
    route(
      'get',
      `${publicBase}/:slug`,
      anyone,
      validate({ params: slugParamsSchema }),
      controller.getPublic,
    ),
    route('get', base, admin, validate({ query: paginationQuerySchema }), controller.listAdmin),
    route('post', base, admin, validate({ body: createLawyerProfileSchema }), controller.create),
    route(
      'patch',
      `${base}/:id`,
      admin,
      validate({ params: idParamsSchema, body: updateLawyerProfileSchema }),
      controller.update,
    ),
    route(
      'post',
      `${base}/:id/publish`,
      admin,
      validate({ params: idParamsSchema }),
      controller.publish,
    ),
    route(
      'post',
      `${base}/:id/unpublish`,
      admin,
      validate({ params: idParamsSchema }),
      controller.unpublish,
    ),
  ];
}
