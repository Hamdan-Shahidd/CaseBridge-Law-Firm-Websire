import type {
  Availability as AvailabilityInput,
  AvailabilitySettings,
  Role,
  SlotsQuery,
  SlotsResponse,
} from '@casebridge/shared';
import mongoose, { type Types } from 'mongoose';
import { addDaysToDate, karachiDate, toUtc } from '../../lib/time.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import { activeFilter, ConsultationModel } from '../bookings/model.js';
import { LawyerProfileModel } from '../lawyers/model.js';
import { UserModel } from '../users/model.js';
import type { Actor } from '../users/service.js';
import { AvailabilityModel, type Availability } from './model.js';
import { generateSlots, type DaySlots } from './slots.js';

export type RoleActor = Actor & { role: Role };

const notFound = () => new AppError(404, 'NOT_FOUND', 'Lawyer not found.');

/** Copies the stored record into plain values. A missing record means nothing is offered yet. */
function toHours(stored: Availability | null | undefined) {
  const plain = (ranges: Availability['weeklyHours']) =>
    ranges.map(({ day, start, end }) => ({ day, start, end }));
  return {
    slotMinutes: stored?.slotMinutes ?? 30,
    weeklyHours: plain(stored?.weeklyHours ?? ([] as unknown as Availability['weeklyHours'])),
    breaks: plain(stored?.breaks ?? ([] as unknown as Availability['breaks'])),
    daysOff: [...(stored?.daysOff ?? [])],
    modes: [...(stored?.modes ?? [])] as AvailabilitySettings['modes'],
    meetingUrl: stored?.meetingUrl ?? null,
  };
}

/**
 * A lawyer visitors can book: listed on the public site, with an active account. Throws 404
 * otherwise.
 */
export async function bookableLawyer(slug: string) {
  const profile = await LawyerProfileModel.findOne({ slug, isPublished: true }).lean();
  if (!profile) throw notFound();
  const user = await UserModel.findById(profile.userId, {
    name: 1,
    email: 1,
    role: 1,
    isActive: 1,
  }).lean();
  if (!user?.isActive || user.role !== 'lawyer') throw notFound();
  const stored = await AvailabilityModel.findOne({ lawyerId: user._id }).lean();
  return { user, profile, availability: toHours(stored) };
}

/** Open slots for a lawyer, leaving out everything already booked or held. */
export async function openSlots(
  lawyerId: Types.ObjectId,
  availability: ReturnType<typeof toHours>,
  query: SlotsQuery,
  now = new Date(),
): Promise<DaySlots[]> {
  const booked = await ConsultationModel.find(
    {
      lawyerId,
      start: mongoose.trusted({
        $gte: toUtc(query.from, '00:00'),
        $lt: toUtc(addDaysToDate(query.from, query.days), '00:00'),
      }),
      ...activeFilter(now),
    },
    { units: 1 },
  ).lean();
  return generateSlots({
    availability,
    from: query.from,
    days: query.days,
    now,
    takenUnits: new Set(booked.flatMap((booking) => booking.units)),
  });
}

export function createAvailabilityService() {
  /** Lawyers reach only their own record; Staff and Admins reach every lawyer's. */
  async function lawyerFor(lawyerId: string, actor: RoleActor) {
    const user = await UserModel.findOne({ _id: lawyerId, role: 'lawyer' }, { name: 1 }).lean();
    if (!user) throw notFound();
    if (actor.role === 'lawyer' && actor.id !== lawyerId) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this.');
    }
    return user;
  }

  function toSettings(
    lawyer: { _id: unknown; name: string },
    stored: Availability | null,
  ): AvailabilitySettings {
    const hours = toHours(stored);
    return {
      lawyerId: String(lawyer._id),
      lawyerName: lawyer.name,
      configured: stored !== null,
      ...hours,
      modes: stored ? hours.modes : ['in_person', 'online'],
    };
  }

  return {
    async listLawyers(actor: RoleActor): Promise<{ id: string; name: string }[]> {
      const lawyers = await UserModel.find(
        {
          role: 'lawyer',
          isActive: true,
          ...(actor.role === 'lawyer' && { _id: actor.id }),
        },
        { name: 1 },
      )
        .sort({ name: 1 })
        .lean();
      return lawyers.map((lawyer) => ({ id: lawyer._id.toString(), name: lawyer.name }));
    },

    async get(lawyerId: string, actor: RoleActor): Promise<AvailabilitySettings> {
      const lawyer = await lawyerFor(lawyerId, actor);
      return toSettings(lawyer, await AvailabilityModel.findOne({ lawyerId }).lean());
    },

    /** Replaces the whole week. Existing bookings are never changed by this. */
    async save(
      lawyerId: string,
      input: AvailabilityInput,
      actor: RoleActor,
    ): Promise<AvailabilitySettings> {
      const lawyer = await lawyerFor(lawyerId, actor);
      const today = karachiDate(new Date());
      const daysOff = [...new Set(input.daysOff)].filter((date) => date >= today).sort();
      const stored = await AvailabilityModel.findOneAndUpdate(
        { lawyerId },
        { ...input, daysOff },
        { upsert: true, returnDocument: 'after', runValidators: true },
      ).lean();
      await audit({
        action: 'availability.update',
        entity: 'availability',
        userId: actor.id,
        entityId: stored._id,
        ip: actor.ip,
      });
      return toSettings(lawyer, stored);
    },

    async publicSlots(slug: string, query: SlotsQuery): Promise<SlotsResponse> {
      const { user, availability } = await bookableLawyer(slug);
      const days = await openSlots(user._id, availability, query);
      return {
        slotMinutes: availability.slotMinutes,
        modes: availability.modes,
        days: days.map((day) => ({
          date: day.date,
          slots: day.slots.map((slot) => ({
            start: slot.start.toISOString(),
            end: slot.end.toISOString(),
          })),
        })),
      };
    },
  };
}

export type AvailabilityService = ReturnType<typeof createAvailabilityService>;
