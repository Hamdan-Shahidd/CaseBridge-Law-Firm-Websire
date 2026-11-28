/** Helpers for booking tests: a bookable lawyer and a way to reach the public booking routes. */
import { slotsResponseSchema } from '@casebridge/shared';
import type { Express } from 'express';
import request from 'supertest';
import { AvailabilityModel } from '../modules/availability/model.js';
import { LawyerProfileModel } from '../modules/lawyers/model.js';
import type { UserDocument } from '../modules/users/model.js';
import { browser, createUser, type TestContext } from './helpers.js';

/** A Friday morning in Pakistan. The first Tuesday after it is 1 December 2026. */
export const NOW = new Date('2026-11-27T05:00:00Z');
/** 09:00, 09:30 and 10:00 on Tuesday 1 December in Karachi. */
export const NINE = '2026-12-01T04:00:00.000Z';
export const NINE_THIRTY = '2026-12-01T04:30:00.000Z';
export const TEN = '2026-12-01T05:00:00.000Z';

let lawyers = 0;

/** A published lawyer who works Tuesdays 09:00 to 12:00 in Karachi. */
export async function createBookableLawyer(
  options: {
    slotMinutes?: 30 | 60;
    isPublished?: boolean;
    modes?: ('in_person' | 'online')[];
    meetingUrl?: string | null;
    name?: string;
  } = {},
): Promise<{ user: UserDocument; slug: string }> {
  lawyers += 1;
  const slug = `lawyer-${lawyers}`;
  const user = await createUser({ role: 'lawyer', name: options.name ?? `Lawyer ${lawyers}` });
  await LawyerProfileModel.create({
    userId: user._id,
    slug,
    city: 'Lahore',
    cityKey: 'lahore',
    isPublished: options.isPublished ?? true,
  });
  await AvailabilityModel.create({
    lawyerId: user._id,
    slotMinutes: options.slotMinutes ?? 30,
    weeklyHours: [{ day: 2, start: '09:00', end: '12:00' }],
    modes: options.modes ?? ['in_person', 'online'],
    meetingUrl:
      options.meetingUrl === undefined ? 'https://meet.example.test/room' : options.meetingUrl,
  });
  return { user, slug };
}

export const data = <T = Record<string, unknown>>(response: { body: unknown }) =>
  (response.body as { data: T }).data;

export const errorCode = (response: { body: unknown }) =>
  (response.body as { error?: { code: string } }).error?.code;

/** Start times offered on a date, as ISO strings. */
export async function openStarts(
  app: Express,
  slug: string,
  date = '2026-12-01',
): Promise<string[]> {
  const response = await request(app)
    .get(`/api/v1/public/lawyers/${slug}/slots?from=${date}&days=1`)
    .expect(200);
  return slotsResponseSchema
    .parse(data(response))
    .days.flatMap((day) => day.slots.map((slot) => slot.start));
}

export function holdSlot(
  app: Express,
  lawyerSlug: string,
  start = NINE,
  extra: Record<string, unknown> = {},
) {
  return browser(app)
    .post('/api/v1/public/bookings/hold')
    .send({ lawyerSlug, start, mode: 'in_person', ...extra });
}

export const VISITOR = {
  name: 'Sana Visitor',
  email: 'sana@example.test',
  phone: '+92 300 1234567',
  summary: 'A question about a rented shop.',
};

export interface Held {
  booking: { id: string; start: string; end: string; holdExpiresAt: string };
  holdToken: string;
}

export const MANAGE_LINK = /\/bookings\/[a-f\d]{24}\/manage#([A-Za-z0-9_-]{43})/;

/** Holds and confirms a slot. Returns the booking id and the secret from the emailed link. */
export async function bookSlot(
  context: TestContext,
  lawyerSlug: string,
  start = NINE,
  visitor: Partial<typeof VISITOR> = {},
): Promise<{ id: string; token: string }> {
  const held = data<Held>(await holdSlot(context.app, lawyerSlug, start).expect(201));
  const details = { ...VISITOR, ...visitor };
  await browser(context.app)
    .post(`/api/v1/public/bookings/${held.booking.id}/confirm`)
    .send({ ...details, holdToken: held.holdToken })
    .expect(200);
  await context.notifier.idle();
  const mail = context.mailer.sent.findLast(
    (message) => message.to === details.email && MANAGE_LINK.test(message.text),
  );
  const token = MANAGE_LINK.exec(mail?.text ?? '')?.[1];
  if (!token) throw new Error('No manage link was emailed');
  return { id: held.booking.id, token };
}
