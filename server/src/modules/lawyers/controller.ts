import type {
  CreateLawyerProfile,
  ListPublicLawyersQuery,
  UpdateLawyerProfile,
} from '@casebridge/shared';
import type { RequestHandler } from 'express';
import { validated } from '../../http/request-info.js';
import { actorOf, idOf, send, slugOf } from '../../http/respond.js';
import type { LawyerService } from './service.js';

type Page = { page: number; limit: number };

export function createLawyerController(lawyers: LawyerService) {
  return {
    listPublic: (async (_req, res) => {
      send(res, await lawyers.listPublic(validated<ListPublicLawyersQuery>(res.locals, 'query')));
    }) satisfies RequestHandler,

    getPublic: (async (_req, res) => {
      send(res, { lawyer: await lawyers.getPublic(slugOf(res)) });
    }) satisfies RequestHandler,

    cities: (async (_req, res) => {
      send(res, { cities: await lawyers.listCities() });
    }) satisfies RequestHandler,

    listAdmin: (async (_req, res) => {
      send(res, await lawyers.listAdmin(validated<Page>(res.locals, 'query')));
    }) satisfies RequestHandler,

    create: (async (req, res) => {
      const body = validated<CreateLawyerProfile>(res.locals, 'body');
      send(res, { profile: await lawyers.create(body, actorOf(req, res)) }, 201);
    }) satisfies RequestHandler,

    update: (async (req, res) => {
      const body = validated<UpdateLawyerProfile>(res.locals, 'body');
      send(res, { profile: await lawyers.update(idOf(res), body, actorOf(req, res)) });
    }) satisfies RequestHandler,

    publish: (async (req, res) => {
      send(res, { profile: await lawyers.publish(idOf(res), actorOf(req, res)) });
    }) satisfies RequestHandler,

    unpublish: (async (req, res) => {
      send(res, { profile: await lawyers.unpublish(idOf(res), actorOf(req, res)) });
    }) satisfies RequestHandler,
  };
}
