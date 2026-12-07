import {
  checklistItemParamsSchema,
  createDocumentRequestSchema,
  idParamsSchema,
  paginationQuerySchema,
  reviewChecklistItemSchema,
  type CreateDocumentRequest,
  type ReviewChecklistItem,
} from '@casebridge/shared';
import type { RequestHandler } from 'express';
import type { Env } from '../../config/env.js';
import { validated } from '../../http/request-info.js';
import { idOf, send } from '../../http/respond.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { validate } from '../../middleware/validate.js';
import { caseActor } from '../cases/controller.js';
import { receiveFile } from '../documents/files.js';
import { fileOf } from '../documents/routes.js';
import type { DocumentService } from '../documents/service.js';
import type { Notifier } from '../notify/notifier.js';
import { createChecklistService } from './service.js';

export function checklistRoutes(deps: {
  env: Env;
  notifier: Notifier;
  documents: DocumentService;
}): RouteDefinition[] {
  const checklists = createChecklistService(deps);
  const manage = { permission: 'documentRequests.manage' } as const;
  const paged = validate({ params: idParamsSchema, query: paginationQuerySchema });
  const page = (locals: Record<string, unknown>) =>
    validated<{ page: number; limit: number }>(locals, 'query');
  const ids = (locals: Record<string, unknown>) =>
    validated<{ id: string; itemId: string }>(locals, 'params');

  const list: RequestHandler = async (req, res) => {
    send(res, await checklists.list(idOf(res), page(res.locals), caseActor(req, res)));
  };
  const create: RequestHandler = async (req, res) => {
    const input = validated<CreateDocumentRequest>(res.locals, 'body');
    const request = await checklists.create(idOf(res), input, caseActor(req, res));
    send(res, { request }, 201);
  };
  const review: RequestHandler = async (req, res) => {
    const { id, itemId } = ids(res.locals);
    const input = validated<ReviewChecklistItem>(res.locals, 'body');
    const request = await checklists.review(id, itemId, input, caseActor(req, res));
    send(res, { request });
  };
  const portalList: RequestHandler = async (req, res) => {
    send(res, await checklists.portalList(idOf(res), page(res.locals), caseActor(req, res)));
  };
  const submit: RequestHandler = async (req, res) => {
    const { id, itemId } = ids(res.locals);
    const request = await checklists.submit(id, itemId, fileOf(req), caseActor(req, res));
    send(res, { request }, 201);
  };

  return [
    route('get', '/api/v1/cases/:id/document-requests', manage, paged, list),
    route(
      'post',
      '/api/v1/cases/:id/document-requests',
      manage,
      validate({ params: idParamsSchema, body: createDocumentRequestSchema }),
      create,
    ),
    route(
      'patch',
      '/api/v1/document-requests/:id/items/:itemId',
      manage,
      validate({ params: checklistItemParamsSchema, body: reviewChecklistItemSchema }),
      review,
    ),
    route(
      'get',
      '/api/v1/portal/cases/:id/checklist',
      { permission: 'portal.read' },
      paged,
      portalList,
    ),
    route(
      'post',
      '/api/v1/portal/document-requests/:id/items/:itemId/file',
      { permission: 'documentRequests.upload' },
      receiveFile,
      validate({ params: checklistItemParamsSchema }),
      submit,
    ),
  ];
}
