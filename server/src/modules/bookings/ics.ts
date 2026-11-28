import { createEvent, type DateArray } from 'ics';
import type { MailAttachment } from '../notify/mailer.js';

const utcParts = (date: Date): DateArray => [
  date.getUTCFullYear(),
  date.getUTCMonth() + 1,
  date.getUTCDate(),
  date.getUTCHours(),
  date.getUTCMinutes(),
];

/**
 * An add-to-calendar file for one consultation. Every version of a booking has the same UID and a
 * higher sequence number, so a calendar app replaces the older entry.
 */
export function consultationCalendar(event: {
  id: string;
  start: Date;
  end: Date;
  sequence: number;
  cancelled: boolean;
  title: string;
  location: string;
}): MailAttachment {
  const { error, value } = createEvent({
    uid: `${event.id}@casebridge`,
    sequence: event.sequence,
    method: 'PUBLISH',
    productId: 'casebridge/consultations',
    start: utcParts(event.start),
    startInputType: 'utc',
    startOutputType: 'utc',
    end: utcParts(event.end),
    endInputType: 'utc',
    endOutputType: 'utc',
    title: event.title,
    location: event.location,
    status: event.cancelled ? 'CANCELLED' : 'CONFIRMED',
  });
  if (error || !value) throw error ?? new Error('The calendar file could not be made');
  return {
    filename: 'consultation.ics',
    contentType: 'text/calendar; charset=utf-8; method=PUBLISH',
    content: value,
  };
}
