import {
  calendarQuerySchema,
  cancelHearingSchema,
  createHearingSchema,
  hearingOutcomeSchema,
  idParamsSchema,
  paginationQuerySchema,
  rescheduleHearingSchema,
  updateHearingSchema,
  type CalendarQuery,
  type CancelHearing,
  type CreateHearing,
  type Hearing,
  type HearingOutcome,
  type RescheduleHearing,
  type UpdateHearing,
} from '@casebridge/shared';
import type { Request, RequestHandler, Response } from 'express';
import type { Logger } from 'pino';
import type { ZodType } from 'zod';
import type { Env } from '../../config/env.js';
import { validated } from '../../http/request-info.js';
import { idOf, send } from '../../http/respond.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { validate } from '../../middleware/validate.js';
import type { CaseActor } from '../cases/access.js';
import { caseActor } from '../cases/controller.js';
import type { Notifier } from '../notify/notifier.js';
import { createHearingQueries } from './queries.js';
import { createHearingService } from './service.js';

export function hearingRoutes(deps: {
  env: Env;
  notifier: Notifier;
  logger: Logger;
}): RouteDefinition[] {
  const hearings = createHearingService(deps);
  const queries = createHearingQueries();
  const read = { permission: 'hearings.read' } as const;
  const write = { permission: 'hearings.write' } as const;

  const calendar: RequestHandler = async (req, res) => {
    const query = validated<CalendarQuery>(res.locals, 'query');
    send(res, await queries.calendar(query, caseActor(req, res)));
  };
  const filters: RequestHandler = async (req, res) => {
    send(res, await queries.filters(caseActor(req, res)));
  };
  const forCase: RequestHandler = async (req, res) => {
    const query = validated<{ page: number; limit: number }>(res.locals, 'query');
    send(res, await queries.forCase(idOf(res), query, caseActor(req, res)));
  };

  /** A handler for one kind of change: the id, the checked body and who is asking. */
  const change =
    <Body>(apply: (id: string, body: Body, actor: CaseActor) => Promise<Hearing>, status = 200) =>
    async (req: Request, res: Response) => {
      const body = validated<Body>(res.locals, 'body');
      send(res, { hearing: await apply(idOf(res), body, caseActor(req, res)) }, status);
    };
  const withBody = (body: ZodType) => validate({ params: idParamsSchema, body });
  const paged = validate({ params: idParamsSchema, query: paginationQuerySchema });
  const one = '/api/v1/hearings/:id';
  const ofCase = '/api/v1/cases/:id/hearings';
  const create = change<CreateHearing>((...args) => hearings.create(...args), 201);
  const reschedule = change<RescheduleHearing>((...args) => hearings.reschedule(...args));
  const update = change<UpdateHearing>((...args) => hearings.update(...args));
  const cancel = change<CancelHearing>((...args) => hearings.cancel(...args));
  const outcome = change<HearingOutcome>((...args) => hearings.recordOutcome(...args));

  return [
    route('get', '/api/v1/hearings', read, validate({ query: calendarQuerySchema }), calendar),
    route('get', '/api/v1/hearings/filters', read, filters),
    route('get', ofCase, read, paged, forCase),
    route('post', ofCase, write, withBody(createHearingSchema), create),
    route('patch', one, write, withBody(updateHearingSchema), update),
    route('post', `${one}/reschedule`, write, withBody(rescheduleHearingSchema), reschedule),
    route('post', `${one}/cancel`, write, withBody(cancelHearingSchema), cancel),
    route('post', `${one}/outcome`, write, withBody(hearingOutcomeSchema), outcome),
  ];
}
