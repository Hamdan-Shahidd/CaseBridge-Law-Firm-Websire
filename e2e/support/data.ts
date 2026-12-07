/** Made-up people and dates. Each run makes its own, so old mail and records never match. */
import { randomInt } from 'node:crypto';

/** Letters only, so it can be part of a person's name. */
export function tag(): string {
  return Array.from({ length: 7 }, () => 'bcdfghjklmnprstvz'[randomInt(17)]).join('');
}

export function person(first: string) {
  const id = tag();
  return { name: `${first} ${id}`, email: `${first.toLowerCase()}.${id}@e2e.example.test`, id };
}

const inPakistan = (options: Intl.DateTimeFormatOptions, locale = 'en-GB') =>
  new Intl.DateTimeFormat(locale, { ...options, timeZone: 'Asia/Karachi' });

/** The calendar date in Pakistan this many days from today, "YYYY-MM-DD". */
export const daysAhead = (days: number) =>
  inPakistan({}, 'en-CA').format(new Date(Date.now() + days * 86_400_000));

/** A date as the emails write it, such as "1 December 2026". */
export const inWords = (date: string) =>
  inPakistan({ day: 'numeric', month: 'long', year: 'numeric' }).format(
    new Date(`${date}T12:00:00+05:00`),
  );

/** The smallest file the app accepts as a PDF. */
export const PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
