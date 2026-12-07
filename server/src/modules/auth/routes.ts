import {
  forgotPasswordRequestSchema,
  loginRequestSchema,
  setPasswordRequestSchema,
  updateLanguageSchema,
} from '@casebridge/shared';
import type { Env } from '../../config/env.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import type { Notifier } from '../notify/notifier.js';
import { createAuthController } from './controller.js';
import { createAuthService } from './service.js';

const MINUTE = 60_000;

export function authRoutes(deps: { env: Env; notifier: Notifier }): RouteDefinition[] {
  const controller = createAuthController(deps.env, createAuthService(deps));
  const base = '/api/v1/auth';

  // Limiters are created per app, so each test app starts with a clean count.
  const loginLimit = createRateLimiter({
    windowMs: 15 * MINUTE,
    limit: deps.env.LOGIN_RATE_LIMIT_MAX,
  });
  const forgotLimit = createRateLimiter({ windowMs: 60 * MINUTE, limit: 5 });
  const linkLimit = createRateLimiter({ windowMs: 15 * MINUTE, limit: 10 });
  const refreshLimit = createRateLimiter({ windowMs: 15 * MINUTE, limit: 60 });

  return [
    route(
      'post',
      `${base}/login`,
      { public: true, rateLimit: loginLimit },
      validate({ body: loginRequestSchema }),
      controller.login,
    ),
    route('post', `${base}/refresh`, { public: true, rateLimit: refreshLimit }, controller.refresh),
    // Public so that signing out still works after the access token has expired.
    route('post', `${base}/logout`, { public: true }, controller.logout),
    route('get', `${base}/me`, { permission: 'auth.session' }, controller.me),
    route(
      'patch',
      `${base}/me/language`,
      { permission: 'auth.session' },
      validate({ body: updateLanguageSchema }),
      controller.updateLanguage,
    ),
    route(
      'post',
      `${base}/forgot-password`,
      { public: true, rateLimit: forgotLimit },
      validate({ body: forgotPasswordRequestSchema }),
      controller.forgotPassword,
    ),
    route(
      'post',
      `${base}/reset-password`,
      { public: true, rateLimit: linkLimit },
      validate({ body: setPasswordRequestSchema }),
      controller.resetPassword,
    ),
    route(
      'post',
      `${base}/accept-invite`,
      { public: true, rateLimit: linkLimit },
      validate({ body: setPasswordRequestSchema }),
      controller.acceptInvite,
    ),
  ];
}
