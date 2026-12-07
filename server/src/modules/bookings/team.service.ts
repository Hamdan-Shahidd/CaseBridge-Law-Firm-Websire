/** The firm's view of consultations, and a client's view of their own. */
import type {
  Consultation as ConsultationDto,
  ListConsultationsQuery,
  Paginated,
  Role,
} from '@casebridge/shared';
import mongoose from 'mongoose';
import type { Env } from '../../config/env.js';
import { addDaysToDate, toUtc } from '../../lib/time.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import type { Notifier } from '../notify/notifier.js';
import { UserModel } from '../users/model.js';
import type { Actor } from '../users/service.js';
import { lawyerOfBooking } from './lawyer.js';
import type { BookingCharges } from './hooks.js';
import { ConsultationModel } from './model.js';
import { createBookingNotices, type StoredConsultation } from './notices.js';

export type ConsultationActor = Actor & { role: Role; email: string };

/** Only real bookings are listed: holds carry no visitor and may vanish. */
const BOOKED = ['confirmed', 'cancelled'] as const;

const notFound = () => new AppError(404, 'NOT_FOUND', 'Consultation not found.');
const forbidden = () => new AppError(403, 'FORBIDDEN', 'You do not have access to this.');

type Listed = StoredConsultation & { createdAt?: Date };

function toDto(booking: Listed, lawyerName: string): ConsultationDto {
  return {
    id: booking._id.toString(),
    lawyerId: booking.lawyerId.toString(),
    lawyerName,
    start: booking.start.toISOString(),
    end: booking.end.toISOString(),
    mode: booking.mode,
    status: booking.status,
    visitor: {
      name: booking.visitor?.name ?? '',
      email: booking.visitor?.email ?? '',
      phone: booking.visitor?.phone ?? '',
    },
    summary: booking.summary,
    cancelledBy: booking.cancelledBy ?? null,
    createdAt: (booking.createdAt ?? booking.start).toISOString(),
  };
}

/** Which bookings this person may reach at all. */
function scope(actor: ConsultationActor) {
  if (actor.role === 'lawyer') return { lawyerId: actor.id };
  if (actor.role === 'client') return { 'visitor.email': actor.email };
  return {};
}

function mayReach(booking: StoredConsultation, actor: ConsultationActor): boolean {
  if (actor.role === 'lawyer') return booking.lawyerId.toString() === actor.id;
  if (actor.role === 'client') return booking.visitor?.email === actor.email;
  return true;
}

export function createConsultationService(deps: {
  env: Env;
  notifier: Notifier;
  charges?: BookingCharges;
}) {
  const notices = createBookingNotices(deps);

  async function findAllowed(id: string, actor: ConsultationActor) {
    const booking = await ConsultationModel.findOne({
      _id: id,
      status: mongoose.trusted({ $in: BOOKED }),
    }).lean();
    if (!booking) throw notFound();
    if (!mayReach(booking, actor)) throw forbidden();
    return booking;
  }

  async function dtoOf(booking: StoredConsultation) {
    const { lawyer } = await lawyerOfBooking(booking.lawyerId);
    return toDto(booking, lawyer.name);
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

  return {
    async list(
      query: ListConsultationsQuery,
      actor: ConsultationActor,
    ): Promise<Paginated<ConsultationDto>> {
      const { page, limit, from, to, lawyerId, status } = query;
      const range = {
        ...(from && { $gte: toUtc(from, '00:00') }),
        ...(to && { $lt: toUtc(addDaysToDate(to, 1), '00:00') }),
      };
      const filter = {
        status: status ?? mongoose.trusted({ $in: BOOKED }),
        ...(lawyerId && { lawyerId }),
        ...((from || to) && { start: mongoose.trusted(range) }),
        // Last, so no query parameter can widen what this person may see.
        ...scope(actor),
      };
      const [bookings, total] = await Promise.all([
        ConsultationModel.find(filter)
          // A client reads theirs as a history, newest first; the firm plans from the soonest.
          .sort(actor.role === 'client' ? { start: -1, _id: -1 } : { start: 1, _id: 1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        ConsultationModel.countDocuments(filter),
      ]);
      const lawyers = await UserModel.find(
        { _id: mongoose.trusted({ $in: bookings.map((booking) => booking.lawyerId) }) },
        { name: 1 },
      ).lean();
      const names = new Map(lawyers.map((lawyer) => [lawyer._id.toString(), lawyer.name]));
      return {
        items: bookings.map((b) => toDto(b, names.get(b.lawyerId.toString()) ?? '')),
        page,
        limit,
        total,
      };
    },

    async get(id: string, actor: ConsultationActor): Promise<ConsultationDto> {
      const booking = await findAllowed(id, actor);
      await record(actor, 'consultation.view', booking._id);
      return dtoOf(booking);
    },

    /** The firm may cancel at any time before the start. Cancelling twice changes nothing. */
    async cancel(id: string, actor: ConsultationActor): Promise<ConsultationDto> {
      const current = await findAllowed(id, actor);
      if (current.status === 'cancelled') return dtoOf(current);
      const now = new Date();
      if (current.start <= now) {
        throw new AppError(409, 'TOO_LATE_TO_CHANGE', 'This consultation has already started.');
      }
      const booking = await ConsultationModel.findOneAndUpdate(
        { _id: id, status: 'confirmed' },
        {
          status: 'cancelled',
          cancelledAt: now,
          cancelledBy: 'firm',
          reminderDueAt: null,
          $inc: { sequence: 1 },
        },
        { returnDocument: 'after' },
      ).lean();
      // Someone else cancelled it in the meantime.
      if (!booking) return dtoOf(await findAllowed(id, actor));

      await record(actor, 'consultation.cancel', booking._id, ['status']);
      const { lawyer } = await lawyerOfBooking(booking.lawyerId);
      await notices.changed('cancelled', booking, lawyer, { by: 'firm' });
      await deps.charges?.cancelled(booking._id, 'firm');
      return toDto(booking, lawyer.name);
    },
  };
}

export type ConsultationService = ReturnType<typeof createConsultationService>;
