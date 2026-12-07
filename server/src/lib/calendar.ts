/**
 * Add-to-calendar files. Every version of an appointment keeps its UID and gets a higher sequence
 * number, so a calendar app replaces the older entry.
 */
import { createEvent, type DateArray, type EventAttributes } from 'ics';
import type { MailAttachment } from '../modules/notify/mailer.js';

const utcParts = (date: Date): DateArray => [
  date.getUTCFullYear(),
  date.getUTCMonth() + 1,
  date.getUTCDate(),
  date.getUTCHours(),
  date.getUTCMinutes(),
];

/** A moment in time, or a whole calendar day ("YYYY-MM-DD") when no time is fixed. */
export type EventTime = { start: Date; end: Date } | { day: string };

function timing(when: EventTime) {
  if ('day' in when) {
    const [year = 0, month = 1, day = 1] = when.day.split('-').map(Number);
    // A day on its own, with a length of one day, makes an all-day entry.
    return { start: [year, month, day] as DateArray, duration: { days: 1 } };
  }
  return {
    start: utcParts(when.start),
    startInputType: 'utc' as const,
    startOutputType: 'utc' as const,
    end: utcParts(when.end),
    endInputType: 'utc' as const,
    endOutputType: 'utc' as const,
  };
}

function calendarFile(
  file: string,
  event: {
    uid: string;
    product: string;
    sequence: number;
    cancelled: boolean;
    title: string;
    location: string;
    when: EventTime;
  },
): MailAttachment {
  const attributes: EventAttributes = {
    uid: event.uid,
    sequence: event.sequence,
    method: 'PUBLISH',
    productId: event.product,
    ...timing(event.when),
    title: event.title,
    location: event.location,
    status: event.cancelled ? 'CANCELLED' : 'CONFIRMED',
  };
  const { error, value } = createEvent(attributes);
  if (error || !value) throw error ?? new Error('The calendar file could not be made');
  return {
    filename: file,
    contentType: 'text/calendar; charset=utf-8; method=PUBLISH',
    content: value,
  };
}

interface Details {
  id: string;
  sequence: number;
  cancelled: boolean;
  title: string;
  location: string;
}

export function consultationCalendar(event: Details & { start: Date; end: Date }): MailAttachment {
  const { id, start, end, ...details } = event;
  return calendarFile('consultation.ics', {
    ...details,
    uid: `${id}@casebridge`,
    product: 'casebridge/consultations',
    when: { start, end },
  });
}

export function hearingCalendar(event: Details & { when: EventTime }): MailAttachment {
  const { id, ...details } = event;
  return calendarFile('hearing.ics', {
    ...details,
    uid: `hearing-${id}@casebridge`,
    product: 'casebridge/hearings',
  });
}
