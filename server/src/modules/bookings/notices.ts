/** The emails a consultation sends, to its visitor and to its lawyer. */
import type { Language } from '@casebridge/shared';
import type { Types } from 'mongoose';
import type { Env } from '../../config/env.js';
import { formatWhen } from '../../lib/time.js';
import type { Notifier } from '../notify/notifier.js';
import type { TemplateKey } from '../notify/templates.js';
import { consultationCalendar } from './ics.js';
import type { Consultation } from './model.js';

export type StoredConsultation = Consultation & { _id: Types.ObjectId };

export interface BookingLawyer {
  id: string;
  name: string;
  email: string;
  language: Language;
  meetingUrl: string | null;
}

type Change = 'booked' | 'rescheduled' | 'cancelled';

export function createBookingNotices(deps: { env: Env; notifier: Notifier }) {
  const { env, notifier } = deps;

  const manageLink = (booking: StoredConsultation, token: string) =>
    `${env.APP_URL}/bookings/${booking._id.toString()}/manage#${token}`;

  function how(booking: StoredConsultation, lawyer: BookingLawyer): string {
    if (booking.mode === 'in_person') return 'In person at the office';
    return lawyer.meetingUrl
      ? `Online. Join at ${lawyer.meetingUrl}`
      : 'Online. The office will send you a video link before the meeting.';
  }

  function calendar(booking: StoredConsultation, lawyer: BookingLawyer, withName: string) {
    return consultationCalendar({
      id: booking._id.toString(),
      start: booking.start,
      end: booking.end,
      sequence: booking.sequence,
      cancelled: booking.status === 'cancelled',
      title: `Consultation with ${withName}`,
      location:
        booking.mode === 'online' ? (lawyer.meetingUrl ?? 'Online') : 'In person at the office',
    });
  }

  async function toVisitor(
    templateKey: TemplateKey,
    booking: StoredConsultation,
    lawyer: BookingLawyer,
    data: Record<string, unknown>,
    attach: boolean,
  ) {
    const { visitor } = booking;
    if (!visitor) return;
    await notifier.notify({
      to: visitor.email,
      userId: booking.userId ?? undefined,
      templateKey,
      data: {
        name: visitor.name,
        lawyerName: lawyer.name,
        when: formatWhen(booking.start, booking.end),
        how: how(booking, lawyer),
        ...data,
      },
      attachments: attach ? [calendar(booking, lawyer, lawyer.name)] : [],
    });
  }

  async function toLawyer(booking: StoredConsultation, lawyer: BookingLawyer, change: string) {
    const visitorName = booking.visitor?.name ?? '';
    await notifier.notify({
      to: lawyer.email,
      userId: lawyer.id,
      templateKey: change ? 'lawyer-booking-changed' : 'lawyer-booking',
      data: {
        name: lawyer.name,
        visitorName,
        change,
        when: formatWhen(booking.start, booking.end),
        how: how(booking, lawyer),
        appLink: `${env.APP_URL}/app/consultations`,
      },
      language: lawyer.language,
      attachments: [calendar(booking, lawyer, visitorName)],
    });
  }

  return {
    async confirmed(booking: StoredConsultation, lawyer: BookingLawyer, token: string) {
      const data = { manageLink: manageLink(booking, token) };
      await toVisitor('booking-confirmed', booking, lawyer, data, true);
      await toLawyer(booking, lawyer, '');
    },

    async changed(
      change: Exclude<Change, 'booked'>,
      booking: StoredConsultation,
      lawyer: BookingLawyer,
      options: { token?: string; by: 'visitor' | 'firm' },
    ) {
      const visitorName = booking.visitor?.name ?? '';
      if (change === 'rescheduled') {
        const data = { manageLink: manageLink(booking, options.token ?? '') };
        await toVisitor('booking-rescheduled', booking, lawyer, data, true);
        await toLawyer(booking, lawyer, `${visitorName} moved their consultation to a new time.`);
        return;
      }
      const byFirm = options.by === 'firm';
      await toVisitor(
        'booking-cancelled',
        booking,
        lawyer,
        {
          cancelledLine: byFirm
            ? `The office has cancelled your consultation with ${lawyer.name}. Please contact the office to arrange another time.`
            : `You cancelled your consultation with ${lawyer.name}.`,
        },
        true,
      );
      await toLawyer(
        booking,
        lawyer,
        byFirm
          ? `The office cancelled the consultation with ${visitorName}.`
          : `${visitorName} cancelled their consultation.`,
      );
    },

    /** Sent a day before. It carries no link: changes are closed by then. */
    async reminder(booking: StoredConsultation, lawyer: BookingLawyer) {
      await toVisitor('booking-reminder', booking, lawyer, {}, false);
    },
  };
}

export type BookingNotices = ReturnType<typeof createBookingNotices>;
