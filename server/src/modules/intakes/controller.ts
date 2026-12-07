import type {
  CreateIntake,
  DecideIntake,
  ListIntakesQuery,
  OpenCase,
  UpdateIntake,
} from '@casebridge/shared';
import type { Request, RequestHandler, Response } from 'express';
import { validated } from '../../http/request-info.js';
import { actorOf, idOf, roleActorOf, send } from '../../http/respond.js';
import type { OpenCaseService } from './open-case.js';
import type { IntakeActor, IntakeService } from './service.js';

export function createIntakeController(intakes: IntakeService, openCase: OpenCaseService) {
  const body = <T>(res: Response) => validated<T>(res.locals, 'body');
  const intakeActor = (req: Request, res: Response) => roleActorOf(req, res) as IntakeActor;

  return {
    create: (async (req, res) => {
      const result = await intakes.create(body<CreateIntake>(res), intakeActor(req, res));
      send(res, { intake: result.intake }, result.created ? 201 : 200);
    }) satisfies RequestHandler,

    list: (async (req, res) => {
      const query = validated<ListIntakesQuery>(res.locals, 'query');
      send(res, await intakes.list(query, intakeActor(req, res)));
    }) satisfies RequestHandler,

    lawyers: (async (_req, res) => {
      send(res, { lawyers: await intakes.lawyers() });
    }) satisfies RequestHandler,

    get: (async (req, res) => {
      send(res, { intake: await intakes.get(idOf(res), intakeActor(req, res)) });
    }) satisfies RequestHandler,

    update: (async (req, res) => {
      const changes = body<UpdateIntake>(res);
      send(res, { intake: await intakes.update(idOf(res), changes, actorOf(req, res)) });
    }) satisfies RequestHandler,

    check: (async (req, res) => {
      send(res, { intake: await intakes.check(idOf(res), actorOf(req, res)) });
    }) satisfies RequestHandler,

    decide: (async (req, res) => {
      const input = body<DecideIntake>(res);
      send(res, { intake: await intakes.decide(idOf(res), input, intakeActor(req, res)) });
    }) satisfies RequestHandler,

    openCase: (async (req, res) => {
      const input = body<OpenCase>(res);
      send(res, await openCase(idOf(res), input, actorOf(req, res)), 201);
    }) satisfies RequestHandler,
  };
}
