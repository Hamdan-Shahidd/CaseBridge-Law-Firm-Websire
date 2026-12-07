import {
  deliveryQuerySchema,
  idParamsSchema,
  paginationQuerySchema,
  templateKeyParamsSchema,
  updateTemplateSchema,
  type DeliveryQuery,
  type UpdateTemplate,
} from '@casebridge/shared';
import type { RequestHandler } from 'express';
import { validated } from '../../http/request-info.js';
import { actorOf, idOf, send } from '../../http/respond.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { currentUser } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { bellService } from './bell.service.js';
import { createDeliveryService } from './delivery.service.js';
import type { Notifier } from './notifier.js';
import { templateService } from './templates.service.js';

export function notificationRoutes(deps: { notifier: Notifier }): RouteDefinition[] {
  const deliveries = createDeliveryService(deps.notifier);
  const own = { permission: 'notifications.read' } as const;
  const admin = { permission: 'admin.settings' } as const;
  const byId = validate({ params: idParamsSchema });
  const keyOf = (locals: Record<string, unknown>) =>
    validated<{ key: string }>(locals, 'params').key;

  const list: RequestHandler = async (_req, res) => {
    const { page, limit } = validated<{ page: number; limit: number }>(res.locals, 'query');
    send(res, await bellService.list(currentUser(res).id, page, limit));
  };
  const unread: RequestHandler = async (_req, res) => {
    send(res, { unread: await bellService.unread(currentUser(res).id) });
  };
  const markRead: RequestHandler = async (_req, res) => {
    await bellService.markRead(currentUser(res).id, idOf(res));
    send(res, { read: true });
  };
  const markAll: RequestHandler = async (_req, res) => {
    await bellService.markAllRead(currentUser(res).id);
    send(res, { read: true });
  };
  const log: RequestHandler = async (_req, res) => {
    send(res, await deliveries.list(validated<DeliveryQuery>(res.locals, 'query')));
  };
  const retry: RequestHandler = async (req, res) => {
    await deliveries.retry(idOf(res), actorOf(req, res));
    send(res, { queued: true });
  };
  const templates: RequestHandler = async (_req, res) => {
    send(res, { templates: await templateService.list() });
  };
  const update: RequestHandler = async (req, res) => {
    const input = validated<UpdateTemplate>(res.locals, 'body');
    const actor = actorOf(req, res);
    send(res, { template: await templateService.update(keyOf(res.locals), input, actor) });
  };
  const reset: RequestHandler = async (req, res) => {
    send(res, { template: await templateService.reset(keyOf(res.locals), actorOf(req, res)) });
  };

  const base = '/api/v1/notifications';
  const mail = '/api/v1/admin/email-templates';
  return [
    route('get', base, own, validate({ query: paginationQuerySchema }), list),
    route('get', `${base}/unread-count`, own, unread),
    route('post', `${base}/read-all`, own, markAll),
    route('patch', `${base}/:id/read`, own, byId, markRead),
    route(
      'get',
      '/api/v1/admin/notifications',
      admin,
      validate({ query: deliveryQuerySchema }),
      log,
    ),
    route('post', '/api/v1/admin/notifications/:id/retry', admin, byId, retry),
    route('get', mail, admin, templates),
    route(
      'put',
      `${mail}/:key`,
      admin,
      validate({ params: templateKeyParamsSchema, body: updateTemplateSchema }),
      update,
    ),
    route(
      'post',
      `${mail}/:key/reset`,
      admin,
      validate({ params: templateKeyParamsSchema }),
      reset,
    ),
  ];
}
