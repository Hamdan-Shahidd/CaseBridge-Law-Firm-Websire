import type {
  AssignLawyers,
  CreateCaseEvent,
  CreateCaseNote,
  ListCasesQuery,
  UpdateCase,
} from '@casebridge/shared';
import type { Request, RequestHandler, Response } from 'express';
import { validated } from '../../http/request-info.js';
import { idOf, roleActorOf, send } from '../../http/respond.js';
import type { CaseActor } from './access.js';
import type { NoteService } from './notes.service.js';
import type { CaseService } from './service.js';
import type { TimelineService } from './timeline.service.js';

interface Page {
  page: number;
  limit: number;
}

export const caseActor = (req: Request, res: Response) => roleActorOf(req, res) as CaseActor;

export function createCaseController(deps: {
  cases: CaseService;
  timeline: TimelineService;
  notes: NoteService;
}) {
  const { cases, timeline, notes } = deps;
  const body = <T>(res: Response) => validated<T>(res.locals, 'body');
  const query = <T>(res: Response) => validated<T>(res.locals, 'query');

  return {
    list: (async (req, res) => {
      send(res, await cases.list(query<ListCasesQuery>(res), caseActor(req, res)));
    }) satisfies RequestHandler,

    filters: (async (req, res) => {
      send(res, await cases.filters(caseActor(req, res)));
    }) satisfies RequestHandler,

    get: (async (req, res) => {
      send(res, { case: await cases.get(idOf(res), caseActor(req, res)) });
    }) satisfies RequestHandler,

    update: (async (req, res) => {
      const changes = body<UpdateCase>(res);
      send(res, { case: await cases.update(idOf(res), changes, caseActor(req, res)) });
    }) satisfies RequestHandler,

    assign: (async (req, res) => {
      const input = body<AssignLawyers>(res);
      send(res, { case: await cases.assign(idOf(res), input, caseActor(req, res)) });
    }) satisfies RequestHandler,

    deactivate: (async (req, res) => {
      send(res, { case: await cases.deactivate(idOf(res), caseActor(req, res)) });
    }) satisfies RequestHandler,

    reactivate: (async (req, res) => {
      send(res, { case: await cases.reactivate(idOf(res), caseActor(req, res)) });
    }) satisfies RequestHandler,

    timeline: (async (req, res) => {
      send(res, await timeline.list(idOf(res), query<Page>(res), caseActor(req, res)));
    }) satisfies RequestHandler,

    addEvent: (async (req, res) => {
      const input = body<CreateCaseEvent>(res);
      send(res, { event: await timeline.add(idOf(res), input, caseActor(req, res)) }, 201);
    }) satisfies RequestHandler,

    hideEvent: (async (req, res) => {
      await timeline.hide(idOf(res), caseActor(req, res));
      send(res, { hidden: true });
    }) satisfies RequestHandler,

    notes: (async (req, res) => {
      send(res, await notes.list(idOf(res), query<Page>(res), caseActor(req, res)));
    }) satisfies RequestHandler,

    addNote: (async (req, res) => {
      const input = body<CreateCaseNote>(res);
      send(res, { note: await notes.add(idOf(res), input, caseActor(req, res)) }, 201);
    }) satisfies RequestHandler,

    hideNote: (async (req, res) => {
      await notes.hide(idOf(res), caseActor(req, res));
      send(res, { hidden: true });
    }) satisfies RequestHandler,
  };
}
