/** The dates of a hearing: when it is, how it reads and when to remind people of it. */
import { addDaysToDate, karachiDate, toUtc } from '../../lib/time.js';

export const REMINDER_TIME = '09:00';

/** The stored fields that follow from a Pakistan date and time. */
export function timing(date: string, time: string | null, now: Date) {
  return {
    date,
    time,
    startsAt: toUtc(date, time ?? '00:00'),
    // 09:00 the day before. A hearing added for today gets none: its own email has just gone.
    reminderDueAt: date > karachiDate(now) ? toUtc(addDaysToDate(date, -1), REMINDER_TIME) : null,
    reminderSentAt: null,
  };
}

export const courtFields = (court: string | null) => ({
  court,
  courtKey: court?.toLowerCase() ?? null,
});
