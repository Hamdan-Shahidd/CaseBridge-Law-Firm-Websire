import {
  createEnquirySchema,
  idParamsSchema,
  listEnquiriesQuerySchema,
  updateEnquirySchema,
} from '@casebridge/shared';
import type { Env } from '../../config/env.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import { createEnquiryController } from './controller.js';
import { createEnquiryService } from './service.js';

const HOUR = 60 * 60_000;

export function enquiryRoutes(env: Env): RouteDefinition[] {
  const controller = createEnquiryController(createEnquiryService(env));
  const submitLimit = createRateLimiter({ windowMs: HOUR, limit: env.ENQUIRY_RATE_LIMIT_MAX });
  const base = '/api/v1/enquiries';

  return [
    route(
      'post',
      '/api/v1/public/enquiries',
      { public: true, rateLimit: submitLimit },
      validate({ body: createEnquirySchema }),
      controller.submit,
    ),
    route(
      'get',
      base,
      { permission: 'enquiries.read' },
      validate({ query: listEnquiriesQuerySchema }),
      controller.list,
    ),
    route(
      'get',
      `${base}/:id`,
      { permission: 'enquiries.read' },
      validate({ params: idParamsSchema }),
      controller.get,
    ),
    route(
      'patch',
      `${base}/:id`,
      { permission: 'enquiries.update' },
      validate({ params: idParamsSchema, body: updateEnquirySchema }),
      controller.update,
    ),
  ];
}
