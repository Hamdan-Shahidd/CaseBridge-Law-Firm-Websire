import {
  attachmentParamsSchema,
  idParamsSchema,
  paginationQuerySchema,
  sendMessageSchema,
} from '@casebridge/shared';
import type { RequestHandler } from 'express';
import type { Env } from '../../config/env.js';
import { validated } from '../../http/request-info.js';
import { idOf, send } from '../../http/respond.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import type { Storage } from '../../lib/storage/index.js';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import { caseActor } from '../cases/controller.js';
import { receiveAttachments } from '../documents/files.js';
import type { Notifier } from '../notify/notifier.js';
import { createMessageService } from './service.js';

export function messageRoutes(deps: {
  env: Env;
  notifier: Notifier;
  storage: Storage;
}): RouteDefinition[] {
  const messages = createMessageService(deps);
  // Each message emails the other side, so a flood would use up the day's email allowance.
  const sendLimit = createRateLimiter({
    windowMs: 15 * 60_000,
    limit: deps.env.MESSAGE_RATE_LIMIT_MAX,
  });
  const read = { permission: 'messages.read' } as const;
  const byId = validate({ params: idParamsSchema });

  const list: RequestHandler = async (req, res) => {
    const query = validated<{ page: number; limit: number }>(res.locals, 'query');
    send(res, await messages.list(idOf(res), query, caseActor(req, res)));
  };
  const create: RequestHandler = async (req, res) => {
    const { body } = validated<{ body: string }>(res.locals, 'body');
    const files = Array.isArray(req.files) ? req.files : [];
    const message = await messages.send(idOf(res), body, files, caseActor(req, res));
    send(res, { message }, 201);
  };
  const markRead: RequestHandler = async (req, res) => {
    send(res, { read: await messages.markRead(idOf(res), caseActor(req, res)) });
  };
  const downloadLink: RequestHandler = async (req, res) => {
    const params = validated<{ id: string; attachmentId: string }>(res.locals, 'params');
    const actor = caseActor(req, res);
    send(res, await messages.downloadLink(params.id, params.attachmentId, actor));
  };

  return [
    route(
      'get',
      '/api/v1/cases/:id/messages',
      read,
      validate({ params: idParamsSchema, query: paginationQuerySchema }),
      list,
    ),
    route(
      'post',
      '/api/v1/cases/:id/messages',
      { permission: 'messages.send', rateLimit: sendLimit },
      receiveAttachments,
      validate({ params: idParamsSchema, body: sendMessageSchema }),
      create,
    ),
    route('post', '/api/v1/cases/:id/messages/read', read, byId, markRead),
    route(
      'post',
      '/api/v1/messages/:id/attachments/:attachmentId/download-link',
      read,
      validate({ params: attachmentParamsSchema }),
      downloadLink,
    ),
  ];
}
