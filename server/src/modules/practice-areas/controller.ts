import type { CreatePracticeArea, UpdatePracticeArea } from '@casebridge/shared';
import type { RequestHandler } from 'express';
import { validated } from '../../http/request-info.js';
import { actorOf, idOf, send, slugOf } from '../../http/respond.js';
import type { PracticeAreaService } from './service.js';

type Page = { page: number; limit: number };

export function createPracticeAreaController(areas: PracticeAreaService) {
  return {
    listPublic: (async (_req, res) => {
      send(res, await areas.listPublic(validated<Page>(res.locals, 'query')));
    }) satisfies RequestHandler,

    getPublic: (async (_req, res) => {
      send(res, { practiceArea: await areas.getPublic(slugOf(res)) });
    }) satisfies RequestHandler,

    listAdmin: (async (_req, res) => {
      send(res, await areas.listAdmin(validated<Page>(res.locals, 'query')));
    }) satisfies RequestHandler,

    create: (async (req, res) => {
      const body = validated<CreatePracticeArea>(res.locals, 'body');
      send(res, { practiceArea: await areas.create(body, actorOf(req, res)) }, 201);
    }) satisfies RequestHandler,

    update: (async (req, res) => {
      const body = validated<UpdatePracticeArea>(res.locals, 'body');
      send(res, { practiceArea: await areas.update(idOf(res), body, actorOf(req, res)) });
    }) satisfies RequestHandler,

    deactivate: (async (req, res) => {
      send(res, { practiceArea: await areas.deactivate(idOf(res), actorOf(req, res)) });
    }) satisfies RequestHandler,

    reactivate: (async (req, res) => {
      send(res, { practiceArea: await areas.reactivate(idOf(res), actorOf(req, res)) });
    }) satisfies RequestHandler,
  };
}
