import {
  askPersonSchema,
  chatSessionParamsSchema,
  listChatsQuerySchema,
  sendChatMessageSchema,
  type AskPerson,
  type ListChatsQuery,
  type SendChat,
} from '@casebridge/shared';
import type { RequestHandler } from 'express';
import type { Env } from '../../config/env.js';
import { validated } from '../../http/request-info.js';
import { actorOf, idOf, send } from '../../http/respond.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import { readCookie } from '../auth/cookies.js';
import { newVisitorKey, type ChatService } from './service.js';

export const CHAT_COOKIE = 'cb_chat';
const PUBLIC_PATH = '/api/v1/public/chat';
const TEN_MINUTES = 10 * 60_000;
const HOUR = 60 * 60_000;
const DAY_MS = 24 * HOUR;

export function chatRoutes(deps: { env: Env; chat: ChatService }): RouteDefinition[] {
  const { env, chat } = deps;
  const anyone = { public: true } as const;
  // Every message may cost a model call, so a visitor's allowance is small.
  const messageLimit = createRateLimiter({ windowMs: TEN_MINUTES, limit: env.CHAT_RATE_LIMIT_MAX });
  const startLimit = createRateLimiter({ windowMs: HOUR, limit: 10 });
  const staff = { permission: 'chats.read' } as const;

  const start: RequestHandler = async (req, res) => {
    const key = newVisitorKey();
    const sessionId = await chat.start(key);
    // Only this browser can continue the conversation: the session id alone opens nothing.
    res.cookie(CHAT_COOKIE, key, {
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: PUBLIC_PATH,
      maxAge: DAY_MS,
    });
    send(res, { sessionId, enabled: chat.enabled }, 201);
  };

  const message: RequestHandler = async (req, res) => {
    const { text } = validated<SendChat>(res.locals, 'body');
    send(res, await chat.send(idOf(res), readCookie(req.cookies, CHAT_COOKIE), text));
  };

  const askPerson: RequestHandler = async (req, res) => {
    const input = validated<AskPerson>(res.locals, 'body');
    const key = readCookie(req.cookies, CHAT_COOKIE);
    await chat.askPerson(idOf(res), key, input, { ip: req.ip });
    send(res, { sent: true }, 201);
  };

  const list: RequestHandler = async (_req, res) => {
    send(res, await chat.list(validated<ListChatsQuery>(res.locals, 'query')));
  };

  const get: RequestHandler = async (req, res) => {
    send(res, { chat: await chat.get(idOf(res), actorOf(req, res)) });
  };

  const params = validate({ params: chatSessionParamsSchema });
  return [
    route('post', `${PUBLIC_PATH}/sessions`, { ...anyone, rateLimit: startLimit }, start),
    route(
      'post',
      `${PUBLIC_PATH}/sessions/:id/messages`,
      { ...anyone, rateLimit: messageLimit },
      validate({ params: chatSessionParamsSchema, body: sendChatMessageSchema }),
      message,
    ),
    route(
      'post',
      `${PUBLIC_PATH}/sessions/:id/ask-person`,
      { ...anyone, rateLimit: messageLimit },
      validate({ params: chatSessionParamsSchema, body: askPersonSchema }),
      askPerson,
    ),
    route('get', '/api/v1/chats', staff, validate({ query: listChatsQuerySchema }), list),
    route('get', '/api/v1/chats/:id', staff, params, get),
  ];
}
