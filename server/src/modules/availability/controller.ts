import type { Availability, SlotsQuery } from '@casebridge/shared';
import type { RequestHandler } from 'express';
import { validated } from '../../http/request-info.js';
import { roleActorOf, send, slugOf } from '../../http/respond.js';
import type { AvailabilityService } from './service.js';

const lawyerIdOf = (locals: Record<string, unknown>) =>
  validated<{ lawyerId: string }>(locals, 'params').lawyerId;

export function createAvailabilityController(availability: AvailabilityService) {
  return {
    slots: (async (_req, res) => {
      const query = validated<SlotsQuery>(res.locals, 'query');
      send(res, await availability.publicSlots(slugOf(res), query));
    }) satisfies RequestHandler,

    lawyers: (async (req, res) => {
      send(res, { lawyers: await availability.listLawyers(roleActorOf(req, res)) });
    }) satisfies RequestHandler,

    get: (async (req, res) => {
      const record = await availability.get(lawyerIdOf(res.locals), roleActorOf(req, res));
      send(res, { availability: record });
    }) satisfies RequestHandler,

    save: (async (req, res) => {
      const body = validated<Availability>(res.locals, 'body');
      const record = await availability.save(lawyerIdOf(res.locals), body, roleActorOf(req, res));
      send(res, { availability: record });
    }) satisfies RequestHandler,
  };
}
