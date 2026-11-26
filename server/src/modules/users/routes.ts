import {
  createUserRequestSchema,
  idParamsSchema,
  listUsersQuerySchema,
  updateUserRequestSchema,
} from '@casebridge/shared';
import type { Env } from '../../config/env.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { validate } from '../../middleware/validate.js';
import type { Notifier } from '../notify/notifier.js';
import { createUserController } from './controller.js';
import { createUserService } from './service.js';

export function adminUserRoutes(deps: { env: Env; notifier: Notifier }): RouteDefinition[] {
  const controller = createUserController(createUserService(deps));
  const base = '/api/v1/admin/users';
  const admin = { permission: 'admin.users' } as const;

  return [
    route('get', base, admin, validate({ query: listUsersQuerySchema }), controller.list),
    route('post', base, admin, validate({ body: createUserRequestSchema }), controller.create),
    route('get', `${base}/:id`, admin, validate({ params: idParamsSchema }), controller.get),
    route(
      'patch',
      `${base}/:id`,
      admin,
      validate({ params: idParamsSchema, body: updateUserRequestSchema }),
      controller.update,
    ),
    route(
      'post',
      `${base}/:id/resend-invite`,
      admin,
      validate({ params: idParamsSchema }),
      controller.resendInvite,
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
