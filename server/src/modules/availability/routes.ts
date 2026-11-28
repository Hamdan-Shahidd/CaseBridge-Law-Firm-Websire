import {
  availabilitySchema,
  lawyerIdParamsSchema,
  slotsQuerySchema,
  slugParamsSchema,
} from '@casebridge/shared';
import { route, type RouteDefinition } from '../../http/routes.js';
import { validate } from '../../middleware/validate.js';
import { createAvailabilityController } from './controller.js';
import { createAvailabilityService } from './service.js';

export function availabilityRoutes(): RouteDefinition[] {
  const controller = createAvailabilityController(createAvailabilityService());
  const base = '/api/v1/availability';
  const team = { permission: 'availability.manage' } as const;

  return [
    route(
      'get',
      '/api/v1/public/lawyers/:slug/slots',
      { public: true },
      validate({ params: slugParamsSchema, query: slotsQuerySchema }),
      controller.slots,
    ),
    route('get', base, team, controller.lawyers),
    route(
      'get',
      `${base}/:lawyerId`,
      team,
      validate({ params: lawyerIdParamsSchema }),
      controller.get,
    ),
    route(
      'put',
      `${base}/:lawyerId`,
      team,
      validate({ params: lawyerIdParamsSchema, body: availabilitySchema }),
      controller.save,
    ),
  ];
}
