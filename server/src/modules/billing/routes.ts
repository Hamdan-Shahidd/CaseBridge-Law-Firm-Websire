import {
  createInvoiceSchema,
  feeAgreementInputSchema,
  idParamsSchema,
  listInvoicesQuerySchema,
  listTimeQuerySchema,
  timeEntryInputSchema,
  updateTimeEntrySchema,
  type CreateFeeAgreement,
  type CreateInvoice,
  type CreateTimeEntry,
  type ListInvoicesQuery,
  type ListTimeQuery,
  type UpdateTimeEntry,
} from '@casebridge/shared';
import type { RequestHandler, Response } from 'express';
import { sendAttachment } from '../../http/attachment.js';
import { validated } from '../../http/request-info.js';
import { idOf, send } from '../../http/respond.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { validate } from '../../middleware/validate.js';
import { caseActor } from '../cases/controller.js';
import type { InvoiceService } from './invoice.service.js';
import { createAgreementService, createTimeService } from './time.service.js';

const query = <T>(res: Response) => validated<T>(res.locals, 'query');
const body = <T>(res: Response) => validated<T>(res.locals, 'body');

const pdf = (res: Response, file: { buffer: Buffer; fileName: string }) =>
  sendAttachment(res, { ...file, mimeType: 'application/pdf', fallbackName: 'invoice.pdf' });

export function billingRoutes({ invoices }: { invoices: InvoiceService }): RouteDefinition[] {
  const time = createTimeService();
  const agreements = createAgreementService();
  const read = { permission: 'billing.read' } as const;
  const write = { permission: 'billing.write' } as const;
  const client = { permission: 'portal.read' } as const;
  const byId = validate({ params: idParamsSchema });
  const withBody = (schema: Parameters<typeof validate>[0]['body']) =>
    validate({ params: idParamsSchema, body: schema });
  const timeList = validate({ params: idParamsSchema, query: listTimeQuerySchema });
  const invoiceList = validate({ params: idParamsSchema, query: listInvoicesQuerySchema });

  const listTime: RequestHandler = async (req, res) => {
    send(res, await time.list(idOf(res), query<ListTimeQuery>(res), caseActor(req, res)));
  };
  const addTime: RequestHandler = async (req, res) => {
    const entry = await time.add(idOf(res), body<CreateTimeEntry>(res), caseActor(req, res));
    send(res, { entry }, 201);
  };
  const updateTime: RequestHandler = async (req, res) => {
    const entry = await time.update(idOf(res), body<UpdateTimeEntry>(res), caseActor(req, res));
    send(res, { entry });
  };
  const removeTime: RequestHandler = async (req, res) => {
    await time.remove(idOf(res), caseActor(req, res));
    send(res, { removed: true });
  };

  const getAgreement: RequestHandler = async (req, res) => {
    send(res, { agreement: await agreements.current(idOf(res), caseActor(req, res)) });
  };
  const setAgreement: RequestHandler = async (req, res) => {
    const input = body<CreateFeeAgreement>(res);
    send(res, { agreement: await agreements.set(idOf(res), input, caseActor(req, res)) });
  };

  const caseInvoices: RequestHandler = async (req, res) => {
    const input = query<ListInvoicesQuery>(res);
    send(res, await invoices.listForCase(idOf(res), input, caseActor(req, res)));
  };
  const allInvoices: RequestHandler = async (req, res) => {
    send(res, await invoices.listAll(query<ListInvoicesQuery>(res), caseActor(req, res)));
  };
  const createInvoice: RequestHandler = async (req, res) => {
    const input = body<CreateInvoice>(res);
    send(res, { invoice: await invoices.create(idOf(res), input, caseActor(req, res)) }, 201);
  };
  const getInvoice: RequestHandler = async (req, res) => {
    send(res, { invoice: await invoices.get(idOf(res), caseActor(req, res)) });
  };
  const issue: RequestHandler = async (req, res) => {
    send(res, { invoice: await invoices.issue(idOf(res), caseActor(req, res)) });
  };
  const voidInvoice: RequestHandler = async (req, res) => {
    send(res, { invoice: await invoices.voidInvoice(idOf(res), caseActor(req, res)) });
  };
  const download: RequestHandler = async (req, res) => {
    pdf(res, await invoices.download(idOf(res), caseActor(req, res)));
  };

  const myInvoices: RequestHandler = async (req, res) => {
    const input = query<ListInvoicesQuery>(res);
    send(res, await invoices.listForClient(idOf(res), input, caseActor(req, res)));
  };
  const myDownload: RequestHandler = async (req, res) => {
    pdf(res, await invoices.downloadForClient(idOf(res), caseActor(req, res)));
  };

  const cases = '/api/v1/cases/:id';
  return [
    route('get', `${cases}/time-entries`, read, timeList, listTime),
    route('post', `${cases}/time-entries`, write, withBody(timeEntryInputSchema), addTime),
    route('patch', '/api/v1/time-entries/:id', write, withBody(updateTimeEntrySchema), updateTime),
    route('post', '/api/v1/time-entries/:id/deactivate', write, byId, removeTime),
    route('get', `${cases}/fee-agreement`, read, byId, getAgreement),
    route('put', `${cases}/fee-agreement`, write, withBody(feeAgreementInputSchema), setAgreement),
    route('get', `${cases}/invoices`, read, invoiceList, caseInvoices),
    route('post', `${cases}/invoices`, write, withBody(createInvoiceSchema), createInvoice),
    route(
      'get',
      '/api/v1/invoices',
      read,
      validate({ query: listInvoicesQuerySchema }),
      allInvoices,
    ),
    route('get', '/api/v1/invoices/:id', read, byId, getInvoice),
    route('post', '/api/v1/invoices/:id/issue', write, byId, issue),
    route('post', '/api/v1/invoices/:id/void', write, byId, voidInvoice),
    route('get', '/api/v1/invoices/:id/pdf', read, byId, download),
    route('get', '/api/v1/portal/cases/:id/invoices', client, invoiceList, myInvoices),
    route('get', '/api/v1/portal/invoices/:id/pdf', client, byId, myDownload),
  ];
}
