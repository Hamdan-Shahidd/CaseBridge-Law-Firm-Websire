import type { RequestHandler } from 'express';
import { send } from '../../http/respond.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { caseActor } from '../cases/controller.js';
import { clientDashboard } from './client.js';
import { adminDashboard, workDashboard } from './team.js';

export function dashboardRoutes(): RouteDefinition[] {
  const work: RequestHandler = async (req, res) => {
    send(res, await workDashboard(caseActor(req, res)));
  };
  const admin: RequestHandler = async (_req, res) => {
    send(res, await adminDashboard());
  };
  const client: RequestHandler = async (req, res) => {
    send(res, await clientDashboard(caseActor(req, res)));
  };

  return [
    route('get', '/api/v1/dashboard/work', { permission: 'cases.read' }, work),
    route('get', '/api/v1/dashboard/admin', { permission: 'admin.users' }, admin),
    route('get', '/api/v1/portal/dashboard', { permission: 'portal.read' }, client),
  ];
}
