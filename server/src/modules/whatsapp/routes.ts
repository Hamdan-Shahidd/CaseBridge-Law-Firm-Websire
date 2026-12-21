import {
  idParamsSchema,
  listWhatsappConversationsQuerySchema,
  paginationQuerySchema,
  sendWhatsappMessageSchema,
  type ListWhatsappConversationsQuery,
  type SendWhatsappMessage,
} from '@casebridge/shared';
import type { Request, RequestHandler } from 'express';
import type { Env } from '../../config/env.js';
import { validated } from '../../http/request-info.js';
import { actorOf, idOf, send } from '../../http/respond.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import { receiveOutgoingFile } from '../documents/files.js';
import type { WhatsAppService } from './service.js';

const MINUTE = 60_000;

/** Characters that could end a header line or change how a download is named. */
const safeHeaderName = (name: string) => name.replace(/[^\w. -]/g, '_').slice(0, 120);

export function whatsappRoutes(deps: { env: Env; whatsapp: WhatsAppService }): RouteDefinition[] {
  const { whatsapp } = deps;
  const base = '/api/v1/whatsapp';
  const read = { permission: 'whatsapp.read' } as const;
  const manage = { permission: 'whatsapp.manage' } as const;
  // WhatsApp restricts accounts that send in bursts, so one person's pace is capped well below that.
  const sendLimit = createRateLimiter({ windowMs: MINUTE, limit: 20 });

  const status: RequestHandler = async (_req, res) => {
    send(res, await whatsapp.status());
  };
  const qr: RequestHandler = async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    send(res, await whatsapp.qr());
  };
  const connect: RequestHandler = async (req, res) => {
    send(res, await whatsapp.connect(actorOf(req, res)));
  };
  const restart: RequestHandler = async (req, res) => {
    send(res, await whatsapp.restart(actorOf(req, res)));
  };
  const disconnect: RequestHandler = async (req, res) => {
    send(res, await whatsapp.disconnect(actorOf(req, res)));
  };
  const conversations: RequestHandler = async (_req, res) => {
    send(
      res,
      await whatsapp.listConversations(
        validated<ListWhatsappConversationsQuery>(res.locals, 'query'),
      ),
    );
  };
  const messages: RequestHandler = async (req, res) => {
    const query = validated<{ page: number; limit: number }>(res.locals, 'query');
    send(res, await whatsapp.messages(idOf(res), query, actorOf(req, res)));
  };
  const sendMessage: RequestHandler = async (req: Request, res) => {
    const input = validated<SendWhatsappMessage>(res.locals, 'body');
    send(res, await whatsapp.send(input, req.file, actorOf(req, res)), 201);
  };
  const media: RequestHandler = async (req, res) => {
    const file = await whatsapp.media(idOf(res), actorOf(req, res));
    res
      .set({
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${safeHeaderName(file.fileName)}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      })
      .send(file.bytes);
  };

  return [
    route('get', `${base}/status`, read, status),
    route('get', `${base}/qr`, manage, qr),
    route('post', `${base}/connect`, manage, connect),
    route('post', `${base}/restart`, manage, restart),
    route('post', `${base}/disconnect`, manage, disconnect),
    route(
      'get',
      `${base}/conversations`,
      read,
      validate({ query: listWhatsappConversationsQuerySchema }),
      conversations,
    ),
    route(
      'get',
      `${base}/conversations/:id/messages`,
      read,
      validate({ params: idParamsSchema, query: paginationQuerySchema }),
      messages,
    ),
    route(
      'post',
      `${base}/messages`,
      { permission: 'whatsapp.send', rateLimit: sendLimit },
      receiveOutgoingFile,
      validate({ body: sendWhatsappMessageSchema }),
      sendMessage,
    ),
    route('get', `${base}/messages/:id/media`, read, validate({ params: idParamsSchema }), media),
  ];
}
