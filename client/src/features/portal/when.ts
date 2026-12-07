/** Words and sums for court dates, which are calendar days in Pakistan. */
import { useTranslation } from 'react-i18next';
import { formatDate, todayInPakistan } from '@/lib/dates';

const atNoon = (date: string) => new Date(`${date}T12:00:00+05:00`);

/** A calendar day in words, such as "14 December 2026". */
export function useCourtDay() {
  const { i18n } = useTranslation();
  return (date: string) => formatDate(atNoon(date).toISOString(), i18n.language);
}

/** The pieces of a date, to set them at different sizes. */
export function dateParts(date: string, language: string) {
  const locale = language === 'ur' ? 'ur-PK' : 'en-GB';
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: 'Asia/Karachi' }).format(atNoon(date));
  return {
    day: part({ day: 'numeric' }),
    weekday: part({ weekday: 'long' }),
    month: part({ month: 'long', year: 'numeric' }),
    full: part({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
  };
}

/** Whole days from today in Pakistan to this date. */
export const daysUntil = (date: string) =>
  Math.round((atNoon(date).getTime() - atNoon(todayInPakistan()).getTime()) / 86_400_000);
