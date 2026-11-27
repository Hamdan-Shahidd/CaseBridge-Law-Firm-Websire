import type { CreateEnquiry, ListEnquiriesQuery, UpdateEnquiry } from '@casebridge/shared';
import type { RequestHandler } from 'express';
import { validated } from '../../http/request-info.js';
import { actorOf, idOf, send } from '../../http/respond.js';
import type { EnquiryService } from './service.js';

export function createEnquiryController(enquiries: EnquiryService) {
  return {
    submit: (async (req, res) => {
      await enquiries.submit(validated<CreateEnquiry>(res.locals, 'body'), { ip: req.ip });
      send(res, { received: true }, 201);
    }) satisfies RequestHandler,

    list: (async (_req, res) => {
      send(res, await enquiries.list(validated<ListEnquiriesQuery>(res.locals, 'query')));
    }) satisfies RequestHandler,

    get: (async (req, res) => {
      send(res, { enquiry: await enquiries.get(idOf(res), actorOf(req, res)) });
    }) satisfies RequestHandler,

    update: (async (req, res) => {
      const body = validated<UpdateEnquiry>(res.locals, 'body');
      send(res, { enquiry: await enquiries.update(idOf(res), body, actorOf(req, res)) });
    }) satisfies RequestHandler,
  };
}
