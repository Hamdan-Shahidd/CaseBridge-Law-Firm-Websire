import type { Permission } from '@casebridge/shared';
import type { Express, RequestHandler } from 'express';
import { requirePermission } from '../middleware/auth.js';

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** Who may call a route. Every route must say; there is no default. */
export type RouteAccess = ({ public: true } | { permission: Permission }) & {
  /** A stricter limiter for this route, on top of the general /api one. */
  rateLimit?: RequestHandler;
};

export interface RouteDefinition {
  method: HttpMethod;
  path: string;
  access: RouteAccess;
  handlers: RequestHandler[];
}

/** Declares a route as data, so the access test can check every route in the table. */
export function route(
  method: HttpMethod,
  path: string,
  access: RouteAccess,
  ...handlers: RequestHandler[]
): RouteDefinition {
  return { method, path, access, handlers };
}

/**
 * Mounts routes with the chain the casebridge-api skill requires:
 * rate limit → requireAuth → requirePermission → (validate → controller).
 */
export function mountRoutes(
  app: Express,
  routes: readonly RouteDefinition[],
  requireAuth: RequestHandler,
): void {
  for (const { method, path, access, handlers } of routes) {
    const chain: RequestHandler[] = [];
    if (access.rateLimit) chain.push(access.rateLimit);
    if ('permission' in access) chain.push(requireAuth, requirePermission(access.permission));
    app[method](path, ...chain, ...handlers);
  }
  app.locals.apiRoutes = routes;
}

export function getApiRoutes(app: Express): readonly RouteDefinition[] {
  return (app.locals.apiRoutes as readonly RouteDefinition[] | undefined) ?? [];
}
