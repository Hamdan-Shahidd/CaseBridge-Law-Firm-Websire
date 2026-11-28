/**
 * Booking by visitors. Double booking is prevented by the unique index on consultations, never by
 * looking first: every write that takes a time can fail with a duplicate key, which becomes
 * SLOT_TAKEN.
 */
import {
  BOOKING_ERRORS,
  CHANGE_CUTOFF_HOURS,
  HOLD_MINUTES,
  type ConfirmBooking,
  type ConsultationMode,
  type CreateHold,
  type HoldResult,
  type PublicBooking,
  type RescheduleBooking,
} from '@casebridge/shared';
import mongoose, { type Types } from 'mongoose';
import type { Env } from '../../config/env.js';
import { isDuplicateKey } from '../../lib/duplicate.js';
import { HOUR_MS, karachiDate, MINUTE_MS, unitsBetween } from '../../lib/time.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import { hashToken, randomToken } from '../auth/tokens.js';
import { bookableLawyer } from '../availability/service.js';
import { generateSlots } from '../availability/slots.js';
import type { Notifier } from '../notify/notifier.js';
import { PracticeAreaModel } from '../practice-areas/model.js';
import { createUserService, type Actor } from '../users/service.js';
import { lawyerOfBooking } from './lawyer.js';
import { ConsultationModel } from './model.js';
import { createBookingNotices, type StoredConsultation } from './notices.js';

const notFound = () => new AppError(404, 'NOT_FOUND', 'Booking not found.');
const slotTaken = () =>
  new AppError(409, BOOKING_ERRORS.slotTaken, 'That time was just taken. Choose another.');
const slotUnavailable = () =>
  new AppError(409, BOOKING_ERRORS.slotUnavailable, 'That time is not available.');
const holdExpired = () =>
  new AppError(409, BOOKING_ERRORS.holdExpired, 'The time is no longer held. Choose it again.');
const tooLate = () =>
  new AppError(
    409,
    BOOKING_ERRORS.tooLate,
    'It is too late to change this online. Please contact the office.',
  );

const cutoff = (now: Date) => new Date(now.getTime() + CHANGE_CUTOFF_HOURS * HOUR_MS);

/** A reminder goes out a day before, unless the booking was made later than that. */
export function reminderDue(start: Date, now: Date): Date | null {
  const due = new Date(start.getTime() - CHANGE_CUTOFF_HOURS * HOUR_MS);
  return due > now ? due : null;
}

type Lawyer = Awaited<ReturnType<typeof bookableLawyer>>;

/** The slot at this instant in the lawyer's schedule, whether or not someone else holds it. */
function offeredSlot(lawyer: Lawyer, start: Date, mode: ConsultationMode, now: Date) {
  const [day] = generateSlots({
    availability: lawyer.availability,
    from: karachiDate(start),
    days: 1,
    now,
    takenUnits: new Set(),
  });
  const slot = day?.slots.find((candidate) => candidate.start.getTime() === start.getTime());
  if (!slot || !lawyer.availability.modes.includes(mode)) throw slotUnavailable();
  return { ...slot, units: unitsBetween(slot.start, slot.end) };
}

/** Holds that ran out no longer block their time, whether or not the clean-up has run. */
function expireStaleHolds(lawyerId: Types.ObjectId, units: number[], now: Date) {
  return ConsultationModel.updateMany(
    {
      lawyerId,
      units: mongoose.trusted({ $in: units }),
      status: 'held',
      holdExpiresAt: mongoose.trusted({ $lte: now }),
    },
    { status: 'expired' },
  );
}

function record(actor: Actor, action: string, id: unknown, fields?: string[]) {
  return audit({
    action,
    entity: 'consultation',
    userId: actor.id,
    entityId: id as string,
    ip: actor.ip,
    meta: fields && { fields },
  });
}

export function createBookingService(deps: { env: Env; notifier: Notifier }) {
  const notices = createBookingNotices(deps);
  const users = createUserService(deps);

  async function publicView(booking: StoredConsultation, now = new Date()): Promise<PublicBooking> {
    const { lawyer, slug } = await lawyerOfBooking(booking.lawyerId);
    return {
      id: booking._id.toString(),
      status: booking.status,
      start: booking.start.toISOString(),
      end: booking.end.toISOString(),
      mode: booking.mode,
      lawyerName: lawyer.name,
      lawyerSlug: slug,
      meetingUrl: booking.mode === 'online' ? lawyer.meetingUrl : null,
      canChange: booking.status === 'confirmed' && booking.start >= cutoff(now),
    };
  }

  /** The booking the emailed link opens. The link dies once the consultation has started. */
  async function findManaged(id: string, token: string, now: Date) {
    const booking = await ConsultationModel.findOne({
      _id: id,
      manageTokenHash: hashToken(token),
    }).lean();
    if (!booking || booking.start <= now) throw notFound();
    return booking;
  }

  /** The booking, if it can still be changed online. */
  async function findChangeable(id: string, token: string, now: Date) {
    const booking = await findManaged(id, token, now);
    if (booking.status !== 'confirmed') throw notFound();
    if (booking.start < cutoff(now)) throw tooLate();
    return booking;
  }

  /** Why a confirmation matched nothing: the hold ran out, or there is nothing to confirm. */
  async function confirmFailure(id: string, holdTokenHash: string) {
    const booking = await ConsultationModel.findOne({ _id: id, holdTokenHash }).lean();
    return booking && (booking.status === 'held' || booking.status === 'expired')
      ? holdExpired()
      : notFound();
  }

  async function createClientAccount(input: ConfirmBooking, actor: Actor) {
    try {
      const { user } = await users.createUser(
        { name: input.name, email: input.email, role: 'client', phone: input.phone },
        { ip: actor.ip },
      );
      return user.id;
    } catch (error) {
      // An existing account is left alone and the visitor is told nothing about it.
      if (error instanceof AppError && error.code === 'EMAIL_TAKEN') return undefined;
      throw error;
    }
  }

  return {
    async hold(input: CreateHold, actor: Actor): Promise<HoldResult> {
      const now = new Date();
      const lawyer = await bookableLawyer(input.lawyerSlug);
      const slot = offeredSlot(lawyer, new Date(input.start), input.mode, now);
      const area = input.practiceAreaSlug
        ? await PracticeAreaModel.findOne(
            { slug: input.practiceAreaSlug, isActive: true },
            { _id: 1 },
          ).lean()
        : null;

      await expireStaleHolds(lawyer.user._id, slot.units, now);
      const holdToken = randomToken();
      const holdExpiresAt = new Date(now.getTime() + HOLD_MINUTES * MINUTE_MS);
      try {
        const booking = await ConsultationModel.create({
          lawyerId: lawyer.user._id,
          practiceAreaId: area?._id ?? null,
          ...slot,
          mode: input.mode,
          status: 'held',
          holdExpiresAt,
          holdTokenHash: hashToken(holdToken),
        });
        await record(actor, 'consultation.hold', booking._id);
        return {
          booking: {
            id: booking._id.toString(),
            start: slot.start.toISOString(),
            end: slot.end.toISOString(),
            holdExpiresAt: holdExpiresAt.toISOString(),
          },
          holdToken,
        };
      } catch (error) {
        if (isDuplicateKey(error)) throw slotTaken();
        throw error;
      }
    },

    async release(id: string, holdToken: string, actor: Actor): Promise<void> {
      const result = await ConsultationModel.updateOne(
        { _id: id, holdTokenHash: hashToken(holdToken), status: 'held' },
        { status: 'expired', holdExpiresAt: new Date() },
      );
      if (result.matchedCount === 0) throw notFound();
      await record(actor, 'consultation.release', id);
    },

    async confirm(id: string, input: ConfirmBooking, actor: Actor): Promise<PublicBooking> {
      const now = new Date();
      const holdTokenHash = hashToken(input.holdToken);
      const held = await ConsultationModel.findOne({ _id: id, holdTokenHash }).lean();
      if (!held) throw notFound();

      const token = randomToken();
      const booking = await ConsultationModel.findOneAndUpdate(
        {
          _id: id,
          holdTokenHash,
          status: 'held',
          holdExpiresAt: mongoose.trusted({ $gt: now }),
        },
        {
          status: 'confirmed',
          holdExpiresAt: null,
          visitor: { name: input.name, email: input.email, phone: input.phone },
          summary: input.summary,
          manageTokenHash: hashToken(token),
          confirmedAt: now,
          reminderDueAt: reminderDue(held.start, now),
          userId: actor.id ?? null,
        },
        { returnDocument: 'after' },
      ).lean();
      if (!booking) throw await confirmFailure(id, holdTokenHash);

      await record(actor, 'consultation.confirm', booking._id);
      const { lawyer } = await lawyerOfBooking(booking.lawyerId);
      await notices.confirmed(booking, lawyer, token);

      if (input.createAccount && !actor.id) {
        const userId = await createClientAccount(input, actor);
        if (userId) await ConsultationModel.updateOne({ _id: booking._id }, { userId });
      }
      return publicView(booking, now);
    },

    async lookup(id: string, token: string): Promise<PublicBooking> {
      const now = new Date();
      return publicView(await findManaged(id, token, now), now);
    },

    /** Moves the same record in one write, so a failed move leaves the old time booked. */
    async reschedule(id: string, input: RescheduleBooking, actor: Actor): Promise<PublicBooking> {
      const now = new Date();
      const current = await findChangeable(id, input.token, now);
      const { slug } = await lawyerOfBooking(current.lawyerId);
      if (!slug) throw slotUnavailable();
      const mode = input.mode ?? current.mode;
      const slot = offeredSlot(await bookableLawyer(slug), new Date(input.start), mode, now);

      await expireStaleHolds(current.lawyerId, slot.units, now);
      let booking: StoredConsultation | null;
      try {
        booking = await ConsultationModel.findOneAndUpdate(
          {
            _id: id,
            manageTokenHash: hashToken(input.token),
            status: 'confirmed',
            start: mongoose.trusted({ $gte: cutoff(now) }),
          },
          {
            ...slot,
            mode,
            reminderDueAt: reminderDue(slot.start, now),
            reminderSentAt: null,
            $inc: { sequence: 1 },
          },
          { returnDocument: 'after' },
        ).lean();
      } catch (error) {
        if (isDuplicateKey(error)) throw slotTaken();
        throw error;
      }
      if (!booking) throw notFound();

      await record(actor, 'consultation.reschedule', booking._id, ['start', 'end', 'mode']);
      const { lawyer } = await lawyerOfBooking(booking.lawyerId);
      await notices.changed('rescheduled', booking, lawyer, { token: input.token, by: 'visitor' });
      return publicView(booking, now);
    },

    async cancel(id: string, token: string, actor: Actor): Promise<PublicBooking> {
      const now = new Date();
      await findChangeable(id, token, now);
      const booking = await ConsultationModel.findOneAndUpdate(
        { _id: id, manageTokenHash: hashToken(token), status: 'confirmed' },
        {
          status: 'cancelled',
          cancelledAt: now,
          cancelledBy: 'visitor',
          reminderDueAt: null,
          $inc: { sequence: 1 },
        },
        { returnDocument: 'after' },
      ).lean();
      if (!booking) throw notFound();

      await record(actor, 'consultation.cancel', booking._id, ['status']);
      const { lawyer } = await lawyerOfBooking(booking.lawyerId);
      await notices.changed('cancelled', booking, lawyer, { by: 'visitor' });
      return publicView(booking, now);
    },
  };
}

export type BookingService = ReturnType<typeof createBookingService>;
