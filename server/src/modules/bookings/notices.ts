/** The emails a consultation sends, to its visitor and to its lawyer. */
import type { Language } from '@casebridge/shared';
import type { Types } from 'mongoose';
import type { Env } from '../../config/env.js';
import { formatWhen } from '../../lib/time.js';
import { emitAutomationEvent } from '../automation/events.js';
import type { Notifier } from '../notify/notifier.js';
import type { TemplateKey } from '../notify/templates.js';
import { emailWords } from '../notify/words.js';
import { UserModel } from '../users/model.js';
import { consultationCalendar } from '../../lib/calendar.js';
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

  function how(booking: StoredConsultation, lawyer: BookingLawyer, language: Language): string {
    const words = emailWords(language);
    if (booking.mode === 'in_person') return words.inPerson;
    return lawyer.meetingUrl ? words.onlineJoin(lawyer.meetingUrl) : words.onlineLater;
  }

  /** The account's language if there is one, otherwise the one the visitor booked in. */
  async function visitorLanguage(booking: StoredConsultation): Promise<Language> {
    const user = booking.userId
      ? await UserModel.findById(booking.userId, { language: 1 }).lean()
      : null;
    return user?.language ?? booking.language ?? 'en';
  }

  function calendar(
    booking: StoredConsultation,
    lawyer: BookingLawyer,
    withName: string,
    language: Language,
  ) {
    const words = emailWords(language);
    return consultationCalendar({
      id: booking._id.toString(),
      start: booking.start,
      end: booking.end,
      sequence: booking.sequence,
      cancelled: booking.status === 'cancelled',
      title: words.consultationWith(withName),
      location: booking.mode === 'online' ? (lawyer.meetingUrl ?? words.online) : words.inPerson,
    });
  }

  async function toVisitor(
    templateKey: TemplateKey,
    booking: StoredConsultation,
    lawyer: BookingLawyer,
    data: (language: Language) => Record<string, unknown>,
    attach: boolean,
  ) {
    const { visitor } = booking;
    if (!visitor) return;
    const language = await visitorLanguage(booking);
    await notifier.notify({
      to: visitor.email,
      userId: booking.userId ?? undefined,
      templateKey,
      language,
      link: '/portal',
      data: {
        name: visitor.name,
        lawyerName: lawyer.name,
        when: formatWhen(booking.start, booking.end, language),
        how: how(booking, lawyer, language),
        ...data(language),
      },
      attachments: attach ? [calendar(booking, lawyer, lawyer.name, language)] : [],
    });
  }

  async function toLawyer(
    booking: StoredConsultation,
    lawyer: BookingLawyer,
    changeOf?: (words: ReturnType<typeof emailWords>) => string,
  ) {
    const change = changeOf?.(emailWords(lawyer.language)) ?? '';
    const visitorName = booking.visitor?.name ?? '';
    await notifier.notify({
      to: lawyer.email,
      userId: lawyer.id,
      templateKey: change ? 'lawyer-booking-changed' : 'lawyer-booking',
      data: {
        name: lawyer.name,
        visitorName,
        change,
        when: formatWhen(booking.start, booking.end, lawyer.language),
        how: how(booking, lawyer, lawyer.language),
        appLink: `${env.APP_URL}/app/consultations`,
      },
      language: lawyer.language,
      link: '/app/consultations',
      attachments: [calendar(booking, lawyer, visitorName, lawyer.language)],
    });
  }

  return {
    async confirmed(booking: StoredConsultation, lawyer: BookingLawyer, token: string) {
      // Never throws, and goes first so an email problem cannot hide the booking from n8n.
      await emitAutomationEvent(env, 'consultation.requested', booking._id);
      const data = { manageLink: manageLink(booking, token) };
      await toVisitor('booking-confirmed', booking, lawyer, () => data, true);
      await toLawyer(booking, lawyer);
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
        await toVisitor('booking-rescheduled', booking, lawyer, () => data, true);
        await toLawyer(booking, lawyer, (words) => words.movedByVisitor(visitorName));
        return;
      }
      const byFirm = options.by === 'firm';
      await toVisitor(
        'booking-cancelled',
        booking,
        lawyer,
        (language) => {
          const words = emailWords(language);
          return {
            cancelledLine: byFirm
              ? words.officeCancelledYours(lawyer.name)
              : words.youCancelled(lawyer.name),
          };
        },
        true,
      );
      await toLawyer(booking, lawyer, (words) =>
        byFirm ? words.cancelledByOffice(visitorName) : words.cancelledByVisitor(visitorName),
      );
    },

    /** Sent a day before (unless n8n sends reminders). It carries no link: changes are closed by then. */
    async reminder(booking: StoredConsultation, lawyer: BookingLawyer) {
      await toVisitor('booking-reminder', booking, lawyer, () => ({}), false);
    },
  };
}

export type BookingNotices = ReturnType<typeof createBookingNotices>;
