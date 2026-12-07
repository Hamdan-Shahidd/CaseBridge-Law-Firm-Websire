import { auditQuerySchema, type AuditQuery } from '@casebridge/shared';
import type { RequestHandler } from 'express';
import { validated } from '../../http/request-info.js';
import { send } from '../../http/respond.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { validate } from '../../middleware/validate.js';
import { auditViewer } from './viewer.js';

export function auditRoutes(): RouteDefinition[] {
  const read = { permission: 'auditLogs.read' } as const;
  const list: RequestHandler = async (_req, res) => {
    send(res, await auditViewer.list(validated<AuditQuery>(res.locals, 'query')));
  };
  const filters: RequestHandler = async (_req, res) => {
    send(res, await auditViewer.filters());
  };

  return [
    route('get', '/api/v1/admin/audit-logs', read, validate({ query: auditQuerySchema }), list),
    route('get', '/api/v1/admin/audit-logs/filters', read, filters),
  ];
}
