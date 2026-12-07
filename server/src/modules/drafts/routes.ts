import {
  createDraftSchema,
  draftParamsSchema,
  idParamsSchema,
  listDraftsQuerySchema,
  updateDraftSchema,
  type CreateDraft,
  type UpdateDraft,
} from '@casebridge/shared';
import type { RequestHandler } from 'express';
import { sendAttachment } from '../../http/attachment.js';
import { validated } from '../../http/request-info.js';
import { idOf, send } from '../../http/respond.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import { caseActor } from '../cases/controller.js';
import { DOCX_MIME, type DraftService } from './service.js';

const HOUR = 60 * 60_000;

export function draftRoutes({ drafts }: { drafts: DraftService }): RouteDefinition[] {
  const write = { permission: 'ai.drafts' } as const;
  const approve = { permission: 'ai.drafts.approve' } as const;
  // Each draft is a model call, so creating them is limited.
  const createLimit = createRateLimiter({ windowMs: HOUR, limit: 30 });
  const byCase = validate({ params: idParamsSchema, query: listDraftsQuerySchema });
  const byId = validate({ params: draftParamsSchema });

  const list: RequestHandler = async (req, res) => {
    const query = validated<{ page: number; limit: number }>(res.locals, 'query');
    send(res, await drafts.list(idOf(res), query, caseActor(req, res)));
  };
  const create: RequestHandler = async (req, res) => {
    const input = validated<CreateDraft>(res.locals, 'body');
    send(res, { draft: await drafts.create(idOf(res), input, caseActor(req, res)) }, 201);
  };
  const get: RequestHandler = async (req, res) => {
    send(res, { draft: await drafts.get(idOf(res), caseActor(req, res)) });
  };
  const update: RequestHandler = async (req, res) => {
    const input = validated<UpdateDraft>(res.locals, 'body');
    send(res, { draft: await drafts.update(idOf(res), input, caseActor(req, res)) });
  };
  const approveDraft: RequestHandler = async (req, res) => {
    send(res, { draft: await drafts.approve(idOf(res), caseActor(req, res)) });
  };
  const share: RequestHandler = async (req, res) => {
    send(res, { draft: await drafts.share(idOf(res), caseActor(req, res)) });
  };
  const download: RequestHandler = async (req, res) => {
    const { buffer, fileName } = await drafts.download(idOf(res), caseActor(req, res));
    sendAttachment(res, { buffer, fileName, mimeType: DOCX_MIME, fallbackName: 'draft.docx' });
  };

  return [
    route('get', '/api/v1/cases/:id/drafts', write, byCase, list),
    route(
      'post',
      '/api/v1/cases/:id/drafts',
      { ...write, rateLimit: createLimit },
      validate({ params: idParamsSchema, body: createDraftSchema }),
      create,
    ),
    route('get', '/api/v1/drafts/:id', write, byId, get),
    route(
      'patch',
      '/api/v1/drafts/:id',
      write,
      validate({ params: draftParamsSchema, body: updateDraftSchema }),
      update,
    ),
    route('post', '/api/v1/drafts/:id/approve', approve, byId, approveDraft),
    route('get', '/api/v1/drafts/:id/docx', write, byId, download),
    route('post', '/api/v1/drafts/:id/share', write, byId, share),
  ];
}
