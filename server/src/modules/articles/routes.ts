import {
  createArticleSchema,
  idParamsSchema,
  listAdminArticlesQuerySchema,
  paginationQuerySchema,
  slugParamsSchema,
  updateArticleSchema,
} from '@casebridge/shared';
import { route, type RouteDefinition } from '../../http/routes.js';
import { validate } from '../../middleware/validate.js';
import { createArticleController } from './controller.js';
import { createArticleService } from './service.js';

export function articleRoutes(): RouteDefinition[] {
  const controller = createArticleController(createArticleService());
  const publicBase = '/api/v1/public/articles';
  const base = '/api/v1/admin/articles';
  const anyone = { public: true } as const;
  const writer = { permission: 'articles.write' } as const;
  const publisher = { permission: 'articles.publish' } as const;

  return [
    route(
      'get',
      publicBase,
      anyone,
      validate({ query: paginationQuerySchema }),
      controller.listPublic,
    ),
    route(
      'get',
      `${publicBase}/:slug`,
      anyone,
      validate({ params: slugParamsSchema }),
      controller.getPublic,
    ),
    route(
      'get',
      base,
      writer,
      validate({ query: listAdminArticlesQuerySchema }),
      controller.listAdmin,
    ),
    route('get', `${base}/:id`, writer, validate({ params: idParamsSchema }), controller.getAdmin),
    route('post', base, writer, validate({ body: createArticleSchema }), controller.create),
    route(
      'patch',
      `${base}/:id`,
      writer,
      validate({ params: idParamsSchema, body: updateArticleSchema }),
      controller.update,
    ),
    route(
      'post',
      `${base}/:id/publish`,
      publisher,
      validate({ params: idParamsSchema }),
      controller.publish,
    ),
    route(
      'post',
      `${base}/:id/unpublish`,
      publisher,
      validate({ params: idParamsSchema }),
      controller.unpublish,
    ),
  ];
}
