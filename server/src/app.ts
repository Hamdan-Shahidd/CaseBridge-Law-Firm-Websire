import { randomUUID } from 'node:crypto';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import type { Env } from './config/env.js';
import { mountRoutes } from './http/routes.js';
import { createJobsTrigger } from './jobs/trigger.js';
import { createFilesHandler, createStorage } from './lib/storage/index.js';
import { createRequireAuth } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errors.js';
import { requireTrustedOrigin } from './middleware/origin.js';
import { createRateLimiter } from './middleware/rate-limit.js';
import { createAiClient, type AiClient } from './modules/ai/client.js';
import { articleRoutes } from './modules/articles/routes.js';
import { automationRoutes } from './modules/automation/routes.js';
import { createWhatsAppWebhook } from './modules/whatsapp/webhook.js';
import { whatsappRoutes } from './modules/whatsapp/routes.js';
import { createWhatsAppService } from './modules/whatsapp/service.js';
import { createWahaClient, type WahaClient } from './modules/whatsapp/waha.js';
import { auditRoutes } from './modules/audit/routes.js';
import { authRoutes } from './modules/auth/routes.js';
import { availabilityRoutes } from './modules/availability/routes.js';
import { createInvoiceService } from './modules/billing/invoice.service.js';
import { billingRoutes } from './modules/billing/routes.js';
import { bookingRoutes } from './modules/bookings/routes.js';
import { createBookingService } from './modules/bookings/service.js';
import { caseRoutes } from './modules/cases/routes.js';
import { internalRoutes } from './modules/chat/internal.js';
import { chatRoutes } from './modules/chat/routes.js';
import { createChatService } from './modules/chat/service.js';
import { checklistRoutes } from './modules/checklists/routes.js';
import { dashboardRoutes } from './modules/dashboard/routes.js';
import { documentRoutes } from './modules/documents/routes.js';
import { createDocumentService } from './modules/documents/service.js';
import { draftRoutes } from './modules/drafts/routes.js';
import { createDraftService } from './modules/drafts/service.js';
import { enquiryRoutes } from './modules/enquiries/routes.js';
import { faqRoutes } from './modules/faqs/routes.js';
import { healthRoutes } from './modules/health/routes.js';
import { hearingRoutes } from './modules/hearings/routes.js';
import { intakeRoutes } from './modules/intakes/routes.js';
import { lawyerRoutes } from './modules/lawyers/routes.js';
import { messageRoutes } from './modules/messages/routes.js';
import type { Notifier } from './modules/notify/notifier.js';
import { notificationRoutes } from './modules/notify/routes.js';
import { paymentRoutes } from './modules/payments/routes.js';
import { createSafepay, type Gateway } from './modules/payments/safepay.js';
import { createPaymentService } from './modules/payments/service.js';
import { createWebhook } from './modules/payments/webhook.js';
import { portalRoutes } from './modules/portal/routes.js';
import { practiceAreaRoutes } from './modules/practice-areas/routes.js';
import { reportRoutes } from './modules/reports/routes.js';
import { settingsRoutes } from './modules/settings/routes.js';
import { supportRoutes } from './modules/support/routes.js';
import { taskRoutes } from './modules/tasks/routes.js';
import { adminUserRoutes } from './modules/users/routes.js';

export interface AppDependencies {
  env: Env;
  logger: Logger;
  notifier: Notifier;
  isDatabaseUp: () => boolean;
  /** The AI service. Tests pass a fake; otherwise it is built from the environment. */
  ai?: AiClient;
  /** Safepay. Tests pass a stand-in; otherwise it is built from the environment. */
  gateway?: Gateway | null;
  /** WAHA (WhatsApp). Tests pass a stand-in; otherwise it is built from the environment. */
  waha?: WahaClient | null;
}

export function createApp({
  env,
  logger,
  notifier,
  isDatabaseUp,
  ai = createAiClient(env),
  gateway = createSafepay(env),
  waha = createWahaClient(env),
}: AppDependencies): Express {
  const invoices = createInvoiceService({ env, notifier });
  const payments = createPaymentService({ env, notifier, gateway, invoices, logger });
  const { charges } = payments;
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(
    pinoHttp({
      logger,
      genReqId: () => randomUUID(),
      // Log no headers or query strings: they can carry cookies, signed-link tokens and names.
      serializers: {
        req: (req: { id: unknown; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          path: req.url.split('?')[0],
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    }),
  );
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGINS, credentials: true }));
  app.use(cookieParser());

  // Not rate limited: hosting health checks and the keep-alive pinger call it often.
  app.use('/health', healthRoutes(isDatabaseUp));

  // Outside /api: a scheduler sends no browser Origin, and proves itself with a secret instead.
  app.post('/internal/jobs/run', createJobsTrigger({ env, notifier, logger }));

  // Safepay's notices prove themselves with a signature over the bytes as sent, so they are read
  // before anything parses or limits browser requests.
  app.post(
    '/api/v1/payments/webhook/safepay',
    express.raw({ type: () => true, limit: '100kb' }),
    createWebhook({ env, payments }),
  );

  // WAHA's incoming-message notices prove themselves with a signature over the bytes as sent.
  const whatsapp = createWhatsAppService({ env, waha, logger });
  app.post(
    '/api/v1/whatsapp/webhook',
    express.raw({ type: () => true, limit: '1mb' }),
    createWhatsAppWebhook({ env, whatsapp }),
  );

  // Local download links carry their own signature, so they need no session or Origin.
  const { storage, local } = createStorage(env);
  if (local) app.get('/files', createFilesHandler(local));
  const documents = createDocumentService({ storage });

  app.use(
    '/api',
    createRateLimiter({ windowMs: env.RATE_LIMIT_WINDOW_MS, limit: env.RATE_LIMIT_MAX }),
  );
  app.use('/api', requireTrustedOrigin(env.CORS_ORIGINS));
  app.use(express.json({ limit: '100kb' }));

  // n8n calls these with its own token. Before /internal, whose token is the AI service's.
  app.use('/internal/automation', automationRoutes(env));

  // Server to server: no session and no browser Origin, only the AI service's own token.
  app.use(
    '/internal',
    internalRoutes({ env, bookings: createBookingService({ env, notifier, charges }) }),
  );

  mountRoutes(
    app,
    [
      ...authRoutes({ env, notifier }),
      ...adminUserRoutes({ env, notifier }),
      ...practiceAreaRoutes(),
      ...lawyerRoutes(),
      ...articleRoutes(),
      ...enquiryRoutes(env),
      ...faqRoutes(),
      ...chatRoutes({ env, chat: createChatService({ env, ai }) }),
      ...availabilityRoutes(),
      ...bookingRoutes({ env, notifier, charges }),
      ...billingRoutes({ invoices }),
      ...paymentRoutes({ env, gateway, payments }),
      ...reportRoutes(),
      ...intakeRoutes({ env, notifier }),
      ...caseRoutes(),
      ...documentRoutes({ documents }),
      ...draftRoutes({ drafts: createDraftService({ ai, documents }) }),
      ...checklistRoutes({ env, notifier, documents }),
      ...messageRoutes({ env, notifier, storage }),
      ...hearingRoutes({ env, notifier, logger }),
      ...portalRoutes(),
      ...supportRoutes(env),
      ...whatsappRoutes({ env, whatsapp }),
      ...taskRoutes({ env, notifier }),
      ...notificationRoutes({ notifier }),
      ...settingsRoutes(),
      ...auditRoutes(),
      ...dashboardRoutes(),
    ],
    createRequireAuth(env),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
