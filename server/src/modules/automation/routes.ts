/**
 * What n8n calls. No session and no browser Origin, only the n8n token. Unset token: these
 * addresses do not exist. Mounted before the AI service's /internal routes, which use another token.
 */
import { objectIdSchema } from '@casebridge/shared';
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import type { Env } from '../../config/env.js';
import { validated } from '../../http/request-info.js';
import { send } from '../../http/respond.js';
import { AppError } from '../../middleware/errors.js';
import { requireServiceToken } from '../../middleware/service-token.js';
import { validate } from '../../middleware/validate.js';
import {
  claimReminders,
  consultationData,
  enquiryData,
  releaseReminder,
  summaryData,
} from './data.js';
import { AutomationEventModel } from './model.js';

const STALE_CLAIM_MS = 10 * 60_000;

const eventParams = z.object({ id: objectIdSchema });
const releaseBody = z.object({ id: objectIdSchema, kind: z.enum(['24h', '2h']) });

export function automationRoutes(env: Env): Router {
  const router = Router();
  router.use(requireServiceToken(env.N8N_API_TOKEN));

  /**
   * n8n's first step. Exactly one execution gets the event: a repeat, or a second execution while
   * the first is running, is told 409 and stops. A claim left for ten minutes counts as abandoned.
   */
  router.post('/events/:id/claim', validate({ params: eventParams }), async (_req, res) => {
    const { id } = validated<z.output<typeof eventParams>>(res.locals, 'params');
    const now = new Date();
    const event = await AutomationEventModel.findOneAndUpdate(
      {
        _id: id,
        $or: [
          { status: mongoose.trusted({ $in: ['pending', 'delivered', 'failed'] }) },
          {
            status: 'claimed',
            claimedAt: mongoose.trusted({ $lte: new Date(now.getTime() - STALE_CLAIM_MS) }),
          },
        ],
      },
      { status: 'claimed', claimedAt: now },
      { returnDocument: 'after' },
    ).lean();
    if (!event) {
      const known = await AutomationEventModel.exists({ _id: id });
      if (!known) throw new AppError(404, 'NOT_FOUND', 'Event not found.');
      throw new AppError(409, 'ALREADY_HANDLED', 'This event is already handled.');
    }

    const refId = event.refId.toString();
    const data =
      event.type === 'consultation.requested'
        ? await consultationData(env, refId)
        : await enquiryData(env, refId);
    if (!data) {
      await AutomationEventModel.updateOne({ _id: id }, { status: 'done', doneAt: now });
      throw new AppError(404, 'NOT_FOUND', 'The record is gone.');
    }
    if ('skip' in data && data.skip) {
      await AutomationEventModel.updateOne({ _id: id }, { status: 'done', doneAt: now });
    }
    send(res, { eventId: id, type: event.type, data });
  });

  /** n8n's last step, after its emails went out. */
  router.post('/events/:id/complete', validate({ params: eventParams }), async (_req, res) => {
    const { id } = validated<z.output<typeof eventParams>>(res.locals, 'params');
    await AutomationEventModel.updateOne(
      { _id: id, status: 'claimed' },
      { status: 'done', doneAt: new Date() },
    );
    send(res, { done: true });
  });

  router.post('/reminders/claim', async (_req, res) => {
    send(res, { items: await claimReminders(env) });
  });

  router.post('/reminders/release', validate({ body: releaseBody }), async (_req, res) => {
    const { id, kind } = validated<z.output<typeof releaseBody>>(res.locals, 'body');
    send(res, { released: await releaseReminder(id, kind) });
  });

  router.get('/summary', async (_req, res) => {
    send(res, await summaryData(env));
  });

  return router;
}
