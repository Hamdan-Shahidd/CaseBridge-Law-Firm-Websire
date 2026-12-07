/**
 * Court dates are calendar days and clock times in Pakistan, held as text ("2026-12-01"), so the
 * arithmetic here is on the days themselves and never depends on the browser's time zone.
 */
import { useTranslation } from 'react-i18next';
import { formatDate } from '@/lib/dates';

export type CalendarMode = 'day' | 'week' | 'month';

const DAY_MS = 86_400_000;
const parse = (date: string) => new Date(`${date}T00:00:00Z`);
const text = (date: Date) => date.toISOString().slice(0, 10);

export const addDays = (date: string, days: number) =>
  text(new Date(parse(date).getTime() + days * DAY_MS));

const mondayOf = (date: string) => addDays(date, -((parse(date).getUTCDay() + 6) % 7));

function monthEnds(date: string) {
  const day = parse(date);
  const [year, month] = [day.getUTCFullYear(), day.getUTCMonth()];
  return {
    first: text(new Date(Date.UTC(year, month, 1))),
    last: text(new Date(Date.UTC(year, month + 1, 0))),
  };
}

/** The first and last day shown; a month view includes the rest of its first and last weeks. */
export function periodOf(mode: CalendarMode, date: string): { from: string; to: string } {
  if (mode === 'day') return { from: date, to: date };
  if (mode === 'week') return { from: mondayOf(date), to: addDays(mondayOf(date), 6) };
  const { first, last } = monthEnds(date);
  return { from: mondayOf(first), to: addDays(mondayOf(last), 6) };
}

/** The day to show after stepping back (-1) or on (1). */
export function step(mode: CalendarMode, date: string, by: 1 | -1): string {
  if (mode === 'day') return addDays(date, by);
  if (mode === 'week') return addDays(date, 7 * by);
  const { first, last } = monthEnds(date);
  return by === 1 ? addDays(last, 1) : monthEnds(addDays(first, -1)).first;
}

const atNoon = (date: string) => `${date}T12:00:00+05:00`;

export function periodTitle(mode: CalendarMode, date: string, language: string): string {
  const locale = language === 'ur' ? 'ur-PK' : 'en-GB';
  if (mode === 'month') {
    return new Intl.DateTimeFormat(locale, {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(parse(date));
  }
  const { from, to } = periodOf(mode, date);
  return from === to
    ? formatDate(atNoon(from), language)
    : `${formatDate(atNoon(from), language)} – ${formatDate(atNoon(to), language)}`;
}

/** Words for a court date, such as "1 December 2026, 09:00". */
export function useCourtDate() {
  const { t, i18n } = useTranslation();
  return (date: string, time: string | null) =>
    t(time ? 'hearings.dateAt' : 'hearings.dateNoTime', {
      date: formatDate(atNoon(date), i18n.language),
      time: time ?? '',
    });
}
