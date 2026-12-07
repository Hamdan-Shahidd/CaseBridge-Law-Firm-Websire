import {
  bookingCheckoutSchema,
  demoOutcomeSchema,
  idParamsSchema,
  listPaymentsQuerySchema,
  offlinePaymentSchema,
  paymentKeySchema,
  paymentSettingsSchema,
  type BookingCheckout,
  type DemoOutcome,
  type ListPaymentsQuery,
  type OfflinePayment,
  type PaymentSettings,
} from '@casebridge/shared';
import type { RequestHandler, Response } from 'express';
import { z } from 'zod';
import type { Env } from '../../config/env.js';
import { validated } from '../../http/request-info.js';
import { actorOf, idOf, send } from '../../http/respond.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { createRequireAuth, currentUser } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import { audit } from '../audit/service.js';
import { createSignedInClient } from '../bookings/signed-in.js';
import { caseActor } from '../cases/controller.js';
import type { Gateway } from './safepay.js';
import type { PaymentService } from './service.js';
import { readPaymentSettings, savePaymentSettings, termsFor } from './settings.js';

const refundBody = z.object({ byHand: z.boolean().default(false) });
const WINDOW_MS = 15 * 60_000;

const body = <T>(res: Response) => validated<T>(res.locals, 'body');

export function paymentRoutes(deps: {
  env: Env;
  gateway: Gateway | null;
  payments: PaymentService;
}): RouteDefinition[] {
  const { env, gateway, payments } = deps;
  const signedInClient = createSignedInClient(createRequireAuth(env));
  const anyone = { public: true } as const;
  // Starting a payment holds a time and opens a checkout, so it is limited like booking.
  const startLimit = createRateLimiter({ windowMs: WINDOW_MS, limit: env.BOOKING_RATE_LIMIT_MAX });
  // The return page asks several times while it waits.
  const lookLimit = createRateLimiter({
    windowMs: WINDOW_MS,
    limit: env.BOOKING_RATE_LIMIT_MAX * 4,
  });
  const byId = validate({ params: idParamsSchema });
  const keyed = validate({ params: idParamsSchema, body: paymentKeySchema });

  const terms: RequestHandler = async (_req, res) => {
    send(res, termsFor(await readPaymentSettings(), gateway));
  };
  const payForBooking: RequestHandler = async (req, res) => {
    const actor = { id: await signedInClient(req, res), ip: req.ip };
    send(res, await payments.payForBooking(body<BookingCheckout>(res), actor), 201);
  };
  const status: RequestHandler = async (_req, res) => {
    const { key } = body<{ key: string }>(res);
    send(res, { payment: await payments.status(idOf(res), key) });
  };
  const demo: RequestHandler = async (_req, res) => {
    send(res, { payment: await payments.demo(body<DemoOutcome>(res), idOf(res)) });
  };
  const payInvoice: RequestHandler = async (req, res) => {
    send(res, await payments.payInvoice(idOf(res), caseActor(req, res)), 201);
  };

  const list: RequestHandler = async (req, res) => {
    const query = validated<ListPaymentsQuery>(res.locals, 'query');
    send(res, await payments.list(query, actorOf(req, res), currentUser(res).language));
  };
  const refund: RequestHandler = async (req, res) => {
    const { byHand } = body<{ byHand: boolean }>(res);
    send(res, {
      payment: await payments.refundByOffice(
        idOf(res),
        byHand,
        actorOf(req, res),
        currentUser(res).language,
      ),
    });
  };
  const offline: RequestHandler = async (req, res) => {
    const input = body<OfflinePayment>(res);
    send(
      res,
      { invoice: await payments.recordOffline(idOf(res), input, caseActor(req, res)) },
      201,
    );
  };

  const settingsView = async () => ({
    settings: await readPaymentSettings(),
    safepay: gateway?.environment ?? null,
  });
  const getSettings: RequestHandler = async (_req, res) => {
    send(res, await settingsView());
  };
  const saveSettings: RequestHandler = async (req, res) => {
    await savePaymentSettings(body<PaymentSettings>(res));
    const actor = actorOf(req, res);
    await audit({
      action: 'settings.payments.update',
      entity: 'settings',
      userId: actor.id,
      ip: actor.ip,
    });
    send(res, await settingsView());
  };

  const base = '/api/v1/public/payments';
  const admin = { permission: 'admin.settings' } as const;
  return [
    route('get', `${base}/terms`, anyone, terms),
    route(
      'post',
      `${base}/booking`,
      { ...anyone, rateLimit: startLimit },
      validate({ body: bookingCheckoutSchema }),
      payForBooking,
    ),
    route('post', `${base}/:id/status`, { ...anyone, rateLimit: lookLimit }, keyed, status),
    route(
      'post',
      `${base}/:id/demo`,
      { ...anyone, rateLimit: startLimit },
      validate({ params: idParamsSchema, body: demoOutcomeSchema }),
      demo,
    ),
    route(
      'post',
      '/api/v1/portal/invoices/:id/checkout',
      { permission: 'payments.checkout' },
      byId,
      payInvoice,
    ),
    route(
      'get',
      '/api/v1/payments',
      { permission: 'payments.read' },
      validate({ query: listPaymentsQuerySchema }),
      list,
    ),
    route(
      'post',
      '/api/v1/payments/:id/refund',
      { permission: 'payments.refund' },
      validate({ params: idParamsSchema, body: refundBody }),
      refund,
    ),
    route(
      'post',
      '/api/v1/invoices/:id/payments',
      { permission: 'payments.record' },
      validate({ params: idParamsSchema, body: offlinePaymentSchema }),
      offline,
    ),
    route('get', '/api/v1/admin/payment-settings', admin, getSettings),
    route(
      'put',
      '/api/v1/admin/payment-settings',
      admin,
      validate({ body: paymentSettingsSchema }),
      saveSettings,
    ),
  ];
}
