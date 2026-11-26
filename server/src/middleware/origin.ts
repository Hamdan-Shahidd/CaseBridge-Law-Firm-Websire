import type { RequestHandler } from 'express';
import { AppError } from './errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Cross-site request forgery guard: a request that changes something must come from one of our own
 * pages. Browsers always send Origin on these requests and scripts on other sites cannot fake it.
 * Routes called by servers (payment webhooks, the AI service) will be mounted outside this check.
 */
export function requireTrustedOrigin(allowedOrigins: readonly string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) {
      next();
      return;
    }
    const origin = req.get('origin');
    if (!origin || !allowed.has(origin)) {
      throw new AppError(
        403,
        'FORBIDDEN_ORIGIN',
        'This request was not sent from the CaseBridge site.',
      );
    }
    next();
  };
}
