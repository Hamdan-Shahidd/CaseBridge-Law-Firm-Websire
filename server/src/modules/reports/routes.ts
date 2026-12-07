import type { RequestHandler } from 'express';
import { actorOf, send } from '../../http/respond.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { audit } from '../audit/service.js';
import { buildReports } from './service.js';

export function reportRoutes(): RouteDefinition[] {
  const get: RequestHandler = async (req, res) => {
    const actor = actorOf(req, res);
    const reports = await buildReports(new Date());
    await audit({ action: 'report.view', entity: 'report', userId: actor.id, ip: actor.ip });
    send(res, { reports });
  };

  return [route('get', '/api/v1/reports', { permission: 'reports.read' }, get)];
}
