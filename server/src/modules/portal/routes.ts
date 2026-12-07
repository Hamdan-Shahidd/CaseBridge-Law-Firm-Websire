import { idParamsSchema, paginationQuerySchema } from '@casebridge/shared';
import type { RequestHandler } from 'express';
import { validated } from '../../http/request-info.js';
import { idOf, send } from '../../http/respond.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { validate } from '../../middleware/validate.js';
import { caseActor } from '../cases/controller.js';
import { createPortalService } from './service.js';

export function portalRoutes(): RouteDefinition[] {
  const portal = createPortalService();
  const client = { permission: 'portal.read' } as const;
  const base = '/api/v1/portal/cases';

  const list: RequestHandler = async (req, res) => {
    const query = validated<{ page: number; limit: number }>(res.locals, 'query');
    send(res, await portal.cases(query, caseActor(req, res)));
  };
  const detail: RequestHandler = async (req, res) => {
    send(res, await portal.caseDetail(idOf(res), caseActor(req, res)));
  };

  return [
    route('get', base, client, validate({ query: paginationQuerySchema }), list),
    route('get', `${base}/:id`, client, validate({ params: idParamsSchema }), detail),
  ];
}
