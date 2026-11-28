import {
  createIntakeSchema,
  decideIntakeSchema,
  idParamsSchema,
  listIntakesQuerySchema,
  openCaseSchema,
  updateIntakeSchema,
} from '@casebridge/shared';
import type { Env } from '../../config/env.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { validate } from '../../middleware/validate.js';
import type { Notifier } from '../notify/notifier.js';
import { createIntakeController } from './controller.js';
import { createOpenCaseService } from './open-case.js';
import { createIntakeService } from './service.js';

export function intakeRoutes(deps: { env: Env; notifier: Notifier }): RouteDefinition[] {
  const controller = createIntakeController(createIntakeService(), createOpenCaseService(deps));
  const base = '/api/v1/intakes';
  const manage = { permission: 'intakes.manage' } as const;
  const byId = validate({ params: idParamsSchema });

  return [
    route('post', base, manage, validate({ body: createIntakeSchema }), controller.create),
    route('get', base, manage, validate({ query: listIntakesQuerySchema }), controller.list),
    route('get', `${base}/lawyers`, manage, controller.lawyers),
    route('get', `${base}/:id`, manage, byId, controller.get),
    route(
      'patch',
      `${base}/:id`,
      manage,
      validate({ params: idParamsSchema, body: updateIntakeSchema }),
      controller.update,
    ),
    route('post', `${base}/:id/conflict-check`, manage, byId, controller.check),
    route(
      'patch',
      `${base}/:id/decision`,
      // A professional judgment: Lawyers only.
      { permission: 'intakes.decide' },
      validate({ params: idParamsSchema, body: decideIntakeSchema }),
      controller.decide,
    ),
    route(
      'post',
      `${base}/:id/open-case`,
      manage,
      validate({ params: idParamsSchema, body: openCaseSchema }),
      controller.openCase,
    ),
  ];
}
