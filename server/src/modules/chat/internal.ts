/**
 * The routes the AI service calls as the chatbot's tools. Business rules stay here: the service
 * only asks. A time can be held only if it was offered in the same conversation, and the hold
 * token never leaves this file.
 */
import { randomBytes } from 'node:crypto';
import {
  bookingDetailsSchema,
  CHAT_ERRORS,
  CONSULTATION_MODES,
  dateSchema,
  HOLD_MINUTES,
  objectIdSchema,
  slugSchema,
  type ConsultationMode,
} from '@casebridge/shared';
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import type { Env } from '../../config/env.js';
import { escapeRegex } from '../../lib/escape-regex.js';
import { formatSlotLabel, karachiDate } from '../../lib/time.js';
import { validated } from '../../http/request-info.js';
import { send } from '../../http/respond.js';
import { AppError } from '../../middleware/errors.js';
import { requireServiceToken } from '../../middleware/service-token.js';
import { validate } from '../../middleware/validate.js';
import { bookableLawyer, openSlots } from '../availability/service.js';
import type { BookingService } from '../bookings/service.js';
import { LawyerProfileModel } from '../lawyers/model.js';
import { PracticeAreaModel } from '../practice-areas/model.js';
import { ChatSessionModel } from './model.js';

const MAX_OFFERED = 12;

const slotsQuery = z.object({
  sessionId: objectIdSchema,
  practiceArea: z.string().trim().max(100).optional(),
  lawyer: slugSchema.optional(),
  from: dateSchema.optional(),
  days: z.coerce.number().int().min(1).max(14).default(7),
});

const holdBody = z.object({
  sessionId: objectIdSchema,
  slotId: z.string().regex(/^[A-Za-z0-9]{4,40}$/),
  mode: z.enum(CONSULTATION_MODES),
});

const confirmBody = bookingDetailsSchema
  .omit({ createAccount: true })
  .extend({ sessionId: objectIdSchema });

const notFound = () => new AppError(404, 'NOT_FOUND', 'Conversation not found.');

async function loadSession(id: string) {
  const session = await ChatSessionModel.findById(id).lean();
  if (!session) throw notFound();
  return session;
}

/** The practice area a visitor or the model named, by its slug or its English name. */
async function findArea(text: string | undefined) {
  if (!text) return null;
  return PracticeAreaModel.findOne({
    isActive: true,
    $or: [{ slug: text.toLowerCase() }, { 'name.en': new RegExp(`^${escapeRegex(text)}$`, 'i') }],
  }).lean();
}

export function internalRoutes(deps: { env: Env; bookings: BookingService }): Router {
  const router = Router();
  router.use(requireServiceToken(deps.env.INTERNAL_API_TOKEN));

  router.get('/slots', validate({ query: slotsQuery }), async (_req, res) => {
    const query = validated<z.output<typeof slotsQuery>>(res.locals, 'query');
    await loadSession(query.sessionId);
    const now = new Date();
    const today = karachiDate(now);
    const from = query.from && query.from > today ? query.from : today;
    const area = await findArea(query.practiceArea);

    const slugs = query.lawyer
      ? [query.lawyer]
      : (
          await LawyerProfileModel.find(
            { isPublished: true, ...(area && { practiceAreaIds: area._id }) },
            { slug: 1 },
          )
            .sort({ slug: 1 })
            .limit(MAX_OFFERED)
            .lean()
        ).map((profile) => profile.slug);

    const found: {
      start: Date;
      lawyerName: string;
      lawyerSlug: string;
      modes: ConsultationMode[];
    }[] = [];
    for (const slug of slugs) {
      const lawyer = await bookableLawyer(slug).catch(() => null);
      if (!lawyer) continue;
      const days = await openSlots(
        lawyer.user._id,
        lawyer.availability,
        { from, days: query.days },
        now,
      );
      for (const day of days) {
        for (const slot of day.slots) {
          found.push({
            start: slot.start,
            lawyerName: lawyer.user.name,
            lawyerSlug: slug,
            modes: lawyer.availability.modes,
          });
        }
      }
    }

    found.sort((a, b) => a.start.getTime() - b.start.getTime());
    const offered = found.slice(0, MAX_OFFERED).map((slot) => ({
      slotId: randomBytes(5).toString('hex'),
      label: formatSlotLabel(slot.start),
      lawyerName: slot.lawyerName,
      lawyerSlug: slot.lawyerSlug,
      practiceAreaSlug: area?.slug ?? null,
      start: slot.start,
      modes: slot.modes,
    }));
    // Replaces the earlier offer: only the newest list can be held.
    await ChatSessionModel.updateOne({ _id: query.sessionId }, { $set: { offeredSlots: offered } });
    send(res, {
      slots: offered.map(({ slotId, label, lawyerName, modes }) => ({
        slotId,
        label,
        lawyerName,
        modes,
      })),
    });
  });

  router.post('/bookings/hold', validate({ body: holdBody }), async (_req, res) => {
    const body = validated<z.output<typeof holdBody>>(res.locals, 'body');
    const session = await loadSession(body.sessionId);
    const slot = session.offeredSlots.find((offered) => offered.slotId === body.slotId);
    if (!slot) {
      throw new AppError(
        409,
        CHAT_ERRORS.slotNotOffered,
        'That time was not offered in this conversation.',
      );
    }
    if (!slot.modes.includes(body.mode)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'That time does not allow that mode.');
    }
    // One live hold per conversation, so a chat cannot tie up a diary.
    if (session.hold) {
      await deps.bookings
        .release(session.hold.bookingId.toString(), session.hold.holdToken, {})
        .catch(() => undefined);
    }
    const held = await deps.bookings.hold(
      {
        lawyerSlug: slot.lawyerSlug,
        start: slot.start.toISOString(),
        mode: body.mode,
        ...(slot.practiceAreaSlug && { practiceAreaSlug: slot.practiceAreaSlug }),
      },
      {},
    );
    await ChatSessionModel.updateOne(
      { _id: body.sessionId },
      { $set: { hold: { bookingId: held.booking.id, holdToken: held.holdToken } } },
    );
    send(res, { minutes: HOLD_MINUTES });
  });

  router.post('/bookings/confirm', async (req, res) => {
    // Checked by hand so the model gets a message it can act on, not a translation key.
    const parsed = confirmBody.safeParse(req.body);
    if (!parsed.success) {
      const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.')))];
      throw new AppError(400, 'VALIDATION_ERROR', `Check these details: ${fields.join(', ')}.`);
    }
    const { sessionId, ...details } = parsed.data;
    const session = await loadSession(sessionId);
    if (!session.hold) {
      throw new AppError(409, CHAT_ERRORS.noHold, 'No time is held. Hold a time first.');
    }
    const booking = await deps.bookings.confirm(
      session.hold.bookingId.toString(),
      { ...details, createAccount: false, holdToken: session.hold.holdToken },
      {},
    );
    await ChatSessionModel.updateOne(
      { _id: sessionId },
      { $set: { bookingId: new mongoose.Types.ObjectId(booking.id), hold: null } },
    );
    send(res, {
      id: booking.id,
      label: formatSlotLabel(new Date(booking.start)),
      lawyerName: booking.lawyerName,
    });
  });

  return router;
}
