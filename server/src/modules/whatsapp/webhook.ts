/**
 * WAHA's webhook. Not part of the browser API: no session and no Origin, only WAHA's HMAC SHA-512
 * signature over the bytes it sent (X-Webhook-Hmac, from the key we gave it when starting the
 * session). WAHA retries a failed delivery, and each event has an id, so a repeat is ignored.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import type { Env } from '../../config/env.js';
import { send } from '../../http/respond.js';
import { AppError } from '../../middleware/errors.js';
import { WhatsAppEventModel } from './model.js';
import type { WhatsAppService } from './service.js';

const envelope = z.object({
  id: z.string().min(1).max(100).optional(),
  event: z.string().max(60),
  session: z.string().max(100),
  me: z.object({ id: z.string().optional(), pushName: z.string().optional() }).nullish(),
  payload: z.unknown(),
});

const messagePayload = z.object({
  id: z.string().min(1).max(200),
  timestamp: z.number(),
  from: z.string().max(100),
  to: z.string().max(100).optional(),
  fromMe: z.boolean(),
  body: z.string().nullish(),
  hasMedia: z.boolean().optional(),
  source: z.string().optional(),
  media: z
    .object({
      url: z
        .string()
        .nullish()
        .transform((value) => value ?? undefined),
      mimetype: z.string().max(150).optional(),
      filename: z.string().max(300).nullish(),
    })
    .nullish(),
  _data: z.unknown().optional(),
});

const ackPayload = z.object({ id: z.string().min(1).max(200), ack: z.number() });
const statusPayload = z.object({ status: z.string().max(60) });

/** True if `signature` is the HMAC SHA-512 of `body` under `key`. */
export function validSignature(key: string, body: Buffer, signature: string): boolean {
  const expected = createHmac('sha512', key).update(body).digest();
  const given = Buffer.from(signature, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function createWhatsAppWebhook(deps: {
  env: Env;
  whatsapp: WhatsAppService;
}): RequestHandler {
  const { env, whatsapp } = deps;

  async function act(event: z.output<typeof envelope>) {
    switch (event.event) {
      case 'session.status': {
        const parsed = statusPayload.safeParse(event.payload);
        if (parsed.success) await whatsapp.onSessionStatus(parsed.data.status, event.me);
        break;
      }
      case 'message': {
        const parsed = messagePayload.safeParse(event.payload);
        if (parsed.success && !parsed.data.fromMe) await whatsapp.onMessage(parsed.data, 'in');
        break;
      }
      case 'message.any': {
        // Our own sends (source "api") are recorded when they are sent, and linked here if that
        // call failed or lost the id; only the phone's own messages are new.
        const parsed = messagePayload.safeParse(event.payload);
        if (parsed.success && parsed.data.fromMe) {
          if (parsed.data.source === 'api') await whatsapp.onOwnSend(parsed.data);
          else await whatsapp.onMessage(parsed.data, 'out');
        }
        break;
      }
      case 'message.ack': {
        const parsed = ackPayload.safeParse(event.payload);
        if (parsed.success) await whatsapp.onAck(parsed.data.id, parsed.data.ack);
        break;
      }
      default:
        // An event we did not ask for: accepted, so WAHA does not send it again.
        break;
    }
  }

  return async (req, res) => {
    const key = env.WAHA_WEBHOOK_HMAC_KEY;
    if (!key) throw new AppError(404, 'NOT_FOUND', 'Not found.');
    const body: unknown = req.body;
    if (
      !Buffer.isBuffer(body) ||
      !validSignature(key, body, req.get('x-webhook-hmac') ?? '') ||
      (req.get('x-webhook-hmac-algorithm') ?? 'sha512').toLowerCase() !== 'sha512'
    ) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Not allowed.');
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(body.toString('utf8'));
    } catch {
      parsed = null;
    }
    const event = envelope.safeParse(parsed);
    // Signed but not an event we understand: accepted, so it is not sent for ever.
    if (!event.success || event.data.session !== env.WAHA_SESSION) {
      send(res, { received: true });
      return;
    }

    const eventId = event.data.id ?? req.get('x-webhook-request-id');
    if (eventId) {
      try {
        await WhatsAppEventModel.create({ eventId, type: event.data.event });
      } catch (error) {
        if ((error as { code?: number }).code === 11000) {
          send(res, { received: true, duplicate: true });
          return;
        }
        throw error;
      }
    }
    try {
      await act(event.data);
    } catch (error) {
      // Not processed: forget the event, so WAHA's retry is handled instead of ignored.
      if (eventId) await WhatsAppEventModel.deleteOne({ eventId }).catch(() => undefined);
      throw error;
    }
    send(res, { received: true });
  };
}
