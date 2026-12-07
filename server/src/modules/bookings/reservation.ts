/**
 * A booking that waits for something before it is confirmed (a fee paid online): the held time
 * keeps the visitor's details, and is confirmed later by whoever was waiting. Nothing here knows
 * about money.
 */
import { CHANGE_CUTOFF_HOURS, type ConfirmBooking } from '@casebridge/shared';
import mongoose, { type Types } from 'mongoose';
import type { Env } from '../../config/env.js';
import { isDuplicateKey } from '../../lib/duplicate.js';
import { HOUR_MS } from '../../lib/time.js';
import { audit } from '../audit/service.js';
import { hashToken, randomToken } from '../auth/tokens.js';
import type { Notifier } from '../notify/notifier.js';
import type { Actor } from '../users/service.js';
import { createClientAccounts } from './accounts.js';
import { lawyerOfBooking } from './lawyer.js';
import { ConsultationModel, expireStaleHolds } from './model.js';
import { createBookingNotices, type StoredConsultation } from './notices.js';
import { holdExpired, notFound } from './problems.js';

/** A reminder goes out a day before, unless the booking was made later than that. */
export function reminderDue(start: Date, now: Date): Date | null {
  const due = new Date(start.getTime() - CHANGE_CUTOFF_HOURS * HOUR_MS);
  return due > now ? due : null;
}

export type Confirmation =
  | { outcome: 'confirmed' | 'duplicate'; booking: StoredConsultation }
  | { outcome: 'unavailable'; booking: StoredConsultation | null };

export function createReservations(deps: { env: Env; notifier: Notifier }) {
  const notices = createBookingNotices(deps);
  const accounts = createClientAccounts(deps);

  return {
    /**
     * Keeps a held time for `until` and saves who it is for. Asking again does not push the end
     * further, so a time cannot be kept for ever by starting over.
     */
    async reserve(
      id: string,
      input: ConfirmBooking,
      actor: Actor,
      until: Date,
    ): Promise<StoredConsultation> {
      const now = new Date();
      const holdTokenHash = hashToken(input.holdToken);
      const held = await ConsultationModel.findOne({ _id: id, holdTokenHash }).lean();
      if (!held || held.status === 'confirmed' || held.status === 'cancelled') throw notFound();
      const booking = await ConsultationModel.findOneAndUpdate(
        { _id: id, holdTokenHash, status: 'held', holdExpiresAt: mongoose.trusted({ $gt: now }) },
        {
          visitor: { name: input.name, email: input.email, phone: input.phone },
          summary: input.summary,
          language: input.language,
          userId: actor.id ?? null,
          wantsAccount: input.createAccount && !actor.id,
          reservedAt: held.reservedAt ?? now,
          holdExpiresAt: held.reservedAt ? held.holdExpiresAt : until,
        },
        { returnDocument: 'after' },
      ).lean();
      if (!booking) throw holdExpired();
      await audit({
        action: 'consultation.reserve',
        entity: 'consultation',
        userId: actor.id,
        entityId: booking._id,
        ip: actor.ip,
      });
      return booking;
    },

    /**
     * Confirms a reserved time, even one whose hold has run out if nobody else has taken it.
     * Calling again with the same `reference` is harmless; a different one means someone paid
     * twice ('duplicate').
     */
    async confirmReserved(id: Types.ObjectId, reference: Types.ObjectId): Promise<Confirmation> {
      const now = new Date();
      const current = await ConsultationModel.findById(id).lean();
      if (!current?.visitor) return { outcome: 'unavailable', booking: current };
      if (current.paymentRef?.equals(reference)) return { outcome: 'confirmed', booking: current };
      if (current.status === 'confirmed') return { outcome: 'duplicate', booking: current };
      if (current.status === 'cancelled' || current.start <= now) {
        return { outcome: 'unavailable', booking: current };
      }

      await expireStaleHolds(current.lawyerId, current.units, now);
      const token = randomToken();
      let booking: StoredConsultation | null;
      try {
        booking = await ConsultationModel.findOneAndUpdate(
          { _id: id, status: mongoose.trusted({ $in: ['held', 'expired'] }) },
          {
            status: 'confirmed',
            holdExpiresAt: null,
            manageTokenHash: hashToken(token),
            confirmedAt: now,
            reminderDueAt: reminderDue(current.start, now),
            paymentRef: reference,
          },
          { returnDocument: 'after' },
        ).lean();
      } catch (error) {
        // Someone else holds or has booked the time since the hold ran out.
        if (isDuplicateKey(error)) return { outcome: 'unavailable', booking: current };
        throw error;
      }
      if (!booking) return { outcome: 'duplicate', booking: current };

      await audit({
        action: 'consultation.confirm',
        entity: 'consultation',
        entityId: booking._id,
      });
      const { lawyer } = await lawyerOfBooking(booking.lawyerId);
      await notices.confirmed(booking, lawyer, token);
      if (booking.wantsAccount && booking.visitor && !booking.userId) {
        const userId = await accounts.create(
          { ...booking.visitor, language: booking.language ?? 'en' },
          {},
        );
        if (userId) await ConsultationModel.updateOne({ _id: booking._id }, { userId });
      }
      return { outcome: 'confirmed', booking };
    },
  };
}

export type Reservations = ReturnType<typeof createReservations>;
