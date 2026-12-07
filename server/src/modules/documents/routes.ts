import {
  idParamsSchema,
  paginationQuerySchema,
  setVisibilitySchema,
  uploadDocumentSchema,
  type DocumentVisibility,
  type UploadDocument,
} from '@casebridge/shared';
import type { Request, RequestHandler } from 'express';
import { validated } from '../../http/request-info.js';
import { idOf, send } from '../../http/respond.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { AppError } from '../../middleware/errors.js';
import { validate } from '../../middleware/validate.js';
import { caseActor } from '../cases/controller.js';
import { receiveFile } from './files.js';
import type { DocumentService } from './service.js';

/** The uploaded file, after receiveFile. */
export function fileOf(req: Request) {
  if (req.file) return req.file;
  throw new AppError(400, 'VALIDATION_ERROR', 'Choose a file.', [
    { path: 'body.file', message: 'validation.required' },
  ]);
}

export function documentRoutes({ documents }: { documents: DocumentService }): RouteDefinition[] {
  const read = { permission: 'cases.read' } as const;
  const write = { permission: 'documents.write' } as const;
  const byId = validate({ params: idParamsSchema });
  const paged = validate({ params: idParamsSchema, query: paginationQuerySchema });
  const page = (locals: Record<string, unknown>) =>
    validated<{ page: number; limit: number }>(locals, 'query');

  const list: RequestHandler = async (req, res) => {
    send(res, await documents.list(idOf(res), page(res.locals), caseActor(req, res)));
  };
  const versions: RequestHandler = async (req, res) => {
    send(res, await documents.versions(idOf(res), page(res.locals), caseActor(req, res)));
  };
  const upload: RequestHandler = async (req, res) => {
    const input = validated<UploadDocument>(res.locals, 'body');
    const document = await documents.upload(idOf(res), fileOf(req), input, caseActor(req, res));
    send(res, { document }, 201);
  };
  const addVersion: RequestHandler = async (req, res) => {
    const document = await documents.addVersion(idOf(res), fileOf(req), caseActor(req, res));
    send(res, { document }, 201);
  };
  const setVisibility: RequestHandler = async (req, res) => {
    const { visibility } = validated<{ visibility: DocumentVisibility }>(res.locals, 'body');
    const actor = caseActor(req, res);
    send(res, { document: await documents.setVisibility(idOf(res), visibility, actor) });
  };
  const deactivate: RequestHandler = async (req, res) => {
    await documents.deactivate(idOf(res), caseActor(req, res));
    send(res, { deactivated: true });
  };
  const downloadLink: RequestHandler = async (req, res) => {
    send(res, await documents.downloadLink(idOf(res), caseActor(req, res)));
  };

  return [
    route('get', '/api/v1/cases/:id/documents', read, paged, list),
    route(
      'post',
      '/api/v1/cases/:id/documents',
      write,
      receiveFile,
      validate({ params: idParamsSchema, body: uploadDocumentSchema }),
      upload,
    ),
    route('get', '/api/v1/documents/:id/versions', read, paged, versions),
    route('post', '/api/v1/documents/:id/versions', write, receiveFile, byId, addVersion),
    route(
      'patch',
      '/api/v1/documents/:id',
      write,
      validate({ params: idParamsSchema, body: setVisibilitySchema }),
      setVisibility,
    ),
    route('post', '/api/v1/documents/:id/deactivate', write, byId, deactivate),
    route(
      'post',
      '/api/v1/documents/:id/download-link',
      { permission: 'documents.download' },
      byId,
      downloadLink,
    ),
  ];
}
