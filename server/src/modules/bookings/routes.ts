import {
  confirmBookingSchema,
  createHoldSchema,
  idParamsSchema,
  listConsultationsQuerySchema,
  manageTokenSchema,
  releaseHoldSchema,
  rescheduleBookingSchema,
} from '@casebridge/shared';
import type { Env } from '../../config/env.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { createRequireAuth } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import type { Notifier } from '../notify/notifier.js';
import { createBookingController } from './controller.js';
import type { BookingCharges } from './hooks.js';
import { createBookingService } from './service.js';
import { createConsultationService } from './team.service.js';

const WINDOW_MS = 15 * 60_000;

export function bookingRoutes(deps: {
  env: Env;
  notifier: Notifier;
  charges?: BookingCharges;
}): RouteDefinition[] {
  const controller = createBookingController({
    bookings: createBookingService(deps),
    consultations: createConsultationService(deps),
    requireAuth: createRequireAuth(deps.env),
  });
  // One allowance for everything a visitor can change, so holds cannot be used to block a diary.
  const bookingLimit = createRateLimiter({
    windowMs: WINDOW_MS,
    limit: deps.env.BOOKING_RATE_LIMIT_MAX,
  });
  const visitor = { public: true, rateLimit: bookingLimit } as const;
  const publicBase = '/api/v1/public/bookings';
  const base = '/api/v1/consultations';
  const byId = validate({ params: idParamsSchema });

  return [
    route(
      'post',
      `${publicBase}/hold`,
      visitor,
      validate({ body: createHoldSchema }),
      controller.hold,
    ),
    route(
      'post',
      `${publicBase}/:id/release`,
      visitor,
      validate({ params: idParamsSchema, body: releaseHoldSchema }),
      controller.release,
    ),
    route(
      'post',
      `${publicBase}/:id/confirm`,
      visitor,
      validate({ params: idParamsSchema, body: confirmBookingSchema }),
      controller.confirm,
    ),
    route(
      'post',
      `${publicBase}/:id/lookup`,
      visitor,
      validate({ params: idParamsSchema, body: manageTokenSchema }),
      controller.lookup,
    ),
    route(
      'patch',
      `${publicBase}/:id/reschedule`,
      visitor,
      validate({ params: idParamsSchema, body: rescheduleBookingSchema }),
      controller.reschedule,
    ),
    route(
      'post',
      `${publicBase}/:id/cancel`,
      visitor,
      validate({ params: idParamsSchema, body: manageTokenSchema }),
      controller.cancel,
    ),
    route(
      'get',
      base,
      { permission: 'consultations.read' },
      validate({ query: listConsultationsQuerySchema }),
      controller.list,
    ),
    route('get', `${base}/:id`, { permission: 'consultations.read' }, byId, controller.get),
    route(
      'post',
      `${base}/:id/cancel`,
      { permission: 'consultations.manage' },
      byId,
      controller.firmCancel,
    ),
  ];
}
