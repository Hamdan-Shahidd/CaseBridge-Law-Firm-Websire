import { addDaysToDate } from '../../lib/time.js';
import type { Session } from './client.js';
import type { DemoApp } from './client.js';
import type { LawyerKey } from './people.js';

export interface Context {
  app: DemoApp;
  /** Today in Pakistan, "YYYY-MM-DD". */
  today: string;
  clerk: Session;
  clerk2: Session;
  admin: Session;
  lawyers: Record<LawyerKey, Session>;
  ids: { clerk: string; clerk2: string } & Record<LawyerKey, string>;
  /** What every demo account signs in with, and its stored form. */
  password: string;
  passwordHash: string;
  say: (message: string) => void;
}

/** A day this many days from today. Sundays are skipped for anything the court hears. */
export function onDay(today: string, days: number, weekdayOnly = false): string {
  const day = addDaysToDate(today, days);
  if (!weekdayOnly || days <= 0) return day;
  // 0 is Sunday here; the court sits on the next day.
  return new Date(`${day}T00:00:00Z`).getUTCDay() === 0 ? addDaysToDate(day, 1) : day;
}

export function pdfForm(file: Buffer, name: string, fields: Record<string, string> = {}): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  form.set('file', new Blob([new Uint8Array(file)], { type: 'application/pdf' }), name);
  return form;
}

export function textForm(body: string): FormData {
  const form = new FormData();
  form.set('body', body);
  return form;
}
