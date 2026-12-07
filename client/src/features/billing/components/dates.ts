import { formatDate } from '@/lib/dates';

/** A calendar date in Pakistan, "YYYY-MM-DD", as people read it. */
export const calendarDay = (date: string, language: string) =>
  formatDate(`${date}T07:00:00Z`, language);

/** Such as "1:30" for ninety minutes. */
export const hoursAndMinutes = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
