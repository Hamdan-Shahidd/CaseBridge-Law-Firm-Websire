import type { CreateArticle, ListAdminArticlesQuery, UpdateArticle } from '@casebridge/shared';
import type { RequestHandler } from 'express';
import { validated } from '../../http/request-info.js';
import { actorOf, idOf, send, slugOf } from '../../http/respond.js';
import { currentUser } from '../../middleware/auth.js';
import type { ArticleService } from './service.js';

type Page = { page: number; limit: number };

export function createArticleController(articles: ArticleService) {
  return {
    listPublic: (async (_req, res) => {
      send(res, await articles.listPublic(validated<Page>(res.locals, 'query')));
    }) satisfies RequestHandler,

    getPublic: (async (_req, res) => {
      send(res, { article: await articles.getPublic(slugOf(res)) });
    }) satisfies RequestHandler,

    listAdmin: (async (_req, res) => {
      send(res, await articles.listAdmin(validated<ListAdminArticlesQuery>(res.locals, 'query')));
    }) satisfies RequestHandler,

    getAdmin: (async (_req, res) => {
      send(res, { article: await articles.getAdmin(idOf(res)) });
    }) satisfies RequestHandler,

    create: (async (req, res) => {
      const body = validated<CreateArticle>(res.locals, 'body');
      send(res, { article: await articles.create(body, actorOf(req, res)) }, 201);
    }) satisfies RequestHandler,

    update: (async (req, res) => {
      const body = validated<UpdateArticle>(res.locals, 'body');
      const actor = { ...actorOf(req, res), role: currentUser(res).role };
      send(res, { article: await articles.update(idOf(res), body, actor) });
    }) satisfies RequestHandler,

    publish: (async (req, res) => {
      send(res, { article: await articles.publish(idOf(res), actorOf(req, res)) });
    }) satisfies RequestHandler,

    unpublish: (async (req, res) => {
      send(res, { article: await articles.unpublish(idOf(res), actorOf(req, res)) });
    }) satisfies RequestHandler,
  };
}
