/**
 * Appointment times. Stored as UTC instants; entered and shown in Asia/Karachi. Calendar dates
 * ("YYYY-MM-DD") and clock times ("HH:mm") in this file always mean Pakistan time.
 */
import { SLOT_STEP_MINUTES, TIME_ZONE } from '@casebridge/shared';
import { TZDate } from '@date-fns/tz';
// The single function's own path: importing from 'date-fns' loads some 300 files, which took 4 to 5
// seconds on a Windows development machine, against 0.3 seconds for this one.
import { format } from 'date-fns/format';

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;
const UNIT_MS = SLOT_STEP_MINUTES * MINUTE_MS;

const inPakistan = (instant: Date) => new TZDate(instant.getTime(), TIME_ZONE);

/** The instant at which a clock in Pakistan shows this date and time. */
export function toUtc(date: string, time: string): Date {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return new Date(new TZDate(year, month - 1, day, hours, minutes, TIME_ZONE).getTime());
}

/** The calendar date in Pakistan at this instant. */
export const karachiDate = (instant: Date): string => format(inPakistan(instant), 'yyyy-MM-dd');

const utcMidnight = (date: string) => new Date(`${date}T00:00:00Z`);

export const addDaysToDate = (date: string, days: number): string =>
  new Date(utcMidnight(date).getTime() + days * DAY_MS).toISOString().slice(0, 10);

/** 1 is Monday and 7 is Sunday. */
export const weekdayOf = (date: string): number => ((utcMidnight(date).getUTCDay() + 6) % 7) + 1;

/**
 * The numbers of the half-hour blocks from `start` up to `end`. Two bookings overlap exactly when
 * they share a block, which is what the unique index on consultations enforces.
 */
export function unitsBetween(start: Date, end: Date): number[] {
  const units: number[] = [];
  for (let unit = Math.floor(start.getTime() / UNIT_MS); unit * UNIT_MS < end.getTime(); unit++) {
    units.push(unit);
  }
  return units;
}

/** For emails, such as "Tuesday 1 December 2026, 09:00 to 09:30 (Pakistan time)". */
export function formatWhen(start: Date, end: Date): string {
  const day = format(inPakistan(start), 'EEEE d MMMM yyyy');
  const from = format(inPakistan(start), 'HH:mm');
  const to = format(inPakistan(end), 'HH:mm');
  return `${day}, ${from} to ${to} (Pakistan time)`;
}
