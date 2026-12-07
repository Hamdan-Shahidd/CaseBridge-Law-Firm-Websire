/** A fixed "now" and a shortcut to a scheduled hearing, for tests. */
import { hearingResponseSchema, type Hearing } from '@casebridge/shared';
import type { Express } from 'express';
import { data } from './booking.js';
import type { seedCase } from './cases.js';
import { signIn } from './helpers.js';

/** Saturday 28 November 2026, 08:00 in Pakistan. */
export const NOW = new Date('2026-11-28T03:00:00Z');
export const TODAY = '2026-11-28';
export const TOMORROW = '2026-11-29';

/** An instant from a Pakistan date and time. */
export const pakistan = (date: string, time: string) => new Date(`${date}T${time}:00+05:00`);

export const hearingOf = (response: { body: unknown }): Hearing =>
  hearingResponseSchema.parse(data(response)).hearing;

type Seeded = Awaited<ReturnType<typeof seedCase>>;

/** Adds a hearing as the case's own lawyer. Returns it with that lawyer's session. */
export async function schedule(
  app: Express,
  seeded: Seeded,
  input: { date: string; time?: string | null; court?: string; purpose?: string },
) {
  const agent = await signIn(app, seeded.lawyer);
  const response = await agent
    .post(`/api/v1/cases/${seeded.id}/hearings`)
    .send({ purpose: 'Arguments', time: '09:00', ...input })
    .expect(201);
  return { hearing: hearingOf(response), agent };
}
