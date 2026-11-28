/** Dates are stored in UTC and always shown in Pakistan time. */
const TIME_ZONE = 'Asia/Karachi';

export function formatDate(iso: string, language = 'en'): string {
  return new Intl.DateTimeFormat(language === 'ur' ? 'ur-PK' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: TIME_ZONE,
  }).format(new Date(iso));
}

export function formatDateTime(iso: string, language = 'en'): string {
  return new Intl.DateTimeFormat(language === 'ur' ? 'ur-PK' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: TIME_ZONE,
  }).format(new Date(iso));
}

const locale = (language: string) => (language === 'ur' ? 'ur-PK' : 'en-GB');

/** A clock time in Pakistan, such as "09:00". */
export function formatTime(iso: string, language = 'en'): string {
  return new Intl.DateTimeFormat(locale(language), {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: TIME_ZONE,
  }).format(new Date(iso));
}

/** The day of an appointment, such as "Tuesday 1 December 2026". */
export function formatDay(iso: string, language = 'en'): string {
  return new Intl.DateTimeFormat(locale(language), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: TIME_ZONE,
  }).format(new Date(iso));
}

/** Today's calendar date in Pakistan, "YYYY-MM-DD". */
export function todayInPakistan(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date());
}
