import { bookingResponseSchema } from '@casebridge/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bookSlot,
  createBookableLawyer,
  data,
  errorCode,
  holdSlot,
  NINE,
  NINE_THIRTY,
  NOW,
  openStarts,
  TEN,
  VISITOR,
} from '../../../test/booking.js';
import { useTestDatabase } from '../../../test/db.js';
import { browser, createTestContext } from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/model.js';
import { ConsultationModel } from '../model.js';

useTestDatabase();

const context = createTestContext({ env: { BOOKING_RATE_LIMIT_MAX: '1000' } });
const { app, mailer, notifier } = context;
const HOURS = 60 * 60_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  mailer.sent.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

async function booked() {
  const lawyer = await createBookableLawyer();
  const booking = await bookSlot(context, lawyer.slug);
  const base = `/api/v1/public/bookings/${booking.id}`;
  mailer.sent.length = 0;
  return {
    ...lawyer,
    ...booking,
    lookup: (token = booking.token) => browser(app).post(`${base}/lookup`).send({ token }),
    move: (start: string, extra: Record<string, unknown> = {}) =>
      browser(app)
        .patch(`${base}/reschedule`)
        .send({ token: booking.token, start, ...extra }),
    cancel: (token = booking.token) => browser(app).post(`${base}/cancel`).send({ token }),
  };
}

const visitorMail = () => mailer.sent.find((message) => message.to === VISITOR.email);
const calendar = () => (visitorMail()?.attachments?.[0]?.content ?? '').replace(/\r\n[ \t]/g, '');

describe('the link in the email', () => {
  it('shows the booking without contact details', async () => {
    const booking = await booked();

    const response = await booking.lookup().expect(200);

    expect(bookingResponseSchema.parse(data(response)).booking).toMatchObject({
      status: 'confirmed',
      start: NINE,
      lawyerSlug: booking.slug,
      canChange: true,
    });
    expect(JSON.stringify(response.body)).not.toContain(VISITOR.phone);
    expect(JSON.stringify(response.body)).not.toContain(VISITOR.email);
  });

  it('answers 404 to a wrong secret, a wrong booking or a hold', async () => {
    const booking = await booked();
    const held = data<{ booking: { id: string }; holdToken: string }>(
      await holdSlot(app, booking.slug, TEN).expect(201),
    );

    await booking.lookup('x'.repeat(43)).expect(404);
    await browser(app)
      .post('/api/v1/public/bookings/000000000000000000000001/lookup')
      .send({ token: booking.token })
      .expect(404);
    await browser(app)
      .post(`/api/v1/public/bookings/${held.booking.id}/lookup`)
      .send({ token: held.holdToken })
      .expect(404);
    await booking.lookup('short').expect(400);
  });

  it('stops working once the consultation has started', async () => {
    const booking = await booked();

    vi.setSystemTime(Date.parse(NINE) + 60_000);

    await booking.lookup().expect(404);
  });
});

describe('rescheduling', () => {
  it('moves the booking, frees the old time and sends the new one', async () => {
    const booking = await booked();

    const response = await booking.move(TEN, { mode: 'online' }).expect(200);
    await notifier.idle();

    expect(bookingResponseSchema.parse(data(response)).booking).toMatchObject({
      start: TEN,
      mode: 'online',
    });
    const starts = await openStarts(app, booking.slug);
    expect(starts).toContain(NINE);
    expect(starts).not.toContain(TEN);
    const stored = await ConsultationModel.findById(booking.id).lean();
    expect(stored).toMatchObject({
      sequence: 1,
      reminderSentAt: null,
      reminderDueAt: new Date('2026-11-30T05:00:00.000Z'),
    });
    expect(visitorMail()?.text).toContain('10:00 to 10:30');
    expect(visitorMail()?.text).toContain(booking.token);
    expect(calendar()).toContain('SEQUENCE:1');
    expect(calendar()).toContain(`UID:${booking.id}@casebridge`);
    expect(mailer.sent.some((message) => message.to === booking.user.email)).toBe(true);
    expect(await AuditLogModel.countDocuments({ action: 'consultation.reschedule' })).toBe(1);
  });

  it('keeps the old time when the new one is taken', async () => {
    const booking = await booked();
    await bookSlot(context, booking.slug, TEN, { email: 'other@example.test' });

    const response = await booking.move(TEN).expect(409);

    expect(errorCode(response)).toBe('SLOT_TAKEN');
    const stored = await ConsultationModel.findById(booking.id).lean();
    expect(stored).toMatchObject({ sequence: 0, status: 'confirmed' });
    expect(stored?.start.toISOString()).toBe(NINE);
  });

  it('may take over a hold that has lapsed', async () => {
    const booking = await booked();
    await holdSlot(app, booking.slug, TEN).expect(201);

    vi.setSystemTime(Date.now() + 11 * 60_000);

    await booking.move(TEN).expect(200);
  });

  it('refuses a time the lawyer does not offer', async () => {
    const booking = await booked();

    const response = await booking.move('2026-12-01T15:00:00.000Z').expect(409);

    expect(errorCode(response)).toBe('SLOT_UNAVAILABLE');
  });

  it('is closed within 24 hours of the start', async () => {
    const booking = await booked();

    vi.setSystemTime(Date.parse(NINE) - 23 * HOURS);

    const shown = await booking.lookup().expect(200);
    expect(bookingResponseSchema.parse(data(shown)).booking.canChange).toBe(false);
    expect(errorCode(await booking.move('2026-12-08T04:00:00.000Z').expect(409))).toBe(
      'TOO_LATE_TO_CHANGE',
    );
    expect(errorCode(await booking.cancel().expect(409))).toBe('TOO_LATE_TO_CHANGE');
  });
});

describe('cancelling', () => {
  it('frees the time and sends a cancellation', async () => {
    const booking = await booked();

    const response = await booking.cancel().expect(200);
    await notifier.idle();

    expect(bookingResponseSchema.parse(data(response)).booking).toMatchObject({
      status: 'cancelled',
      canChange: false,
    });
    expect(await openStarts(app, booking.slug)).toContain(NINE);
    expect(visitorMail()?.text).toContain('You cancelled');
    expect(calendar()).toContain('STATUS:CANCELLED');
    expect(calendar()).toContain('SEQUENCE:1');
    const stored = await ConsultationModel.findById(booking.id).lean();
    expect(stored).toMatchObject({ cancelledBy: 'visitor' });
    await holdSlot(app, booking.slug, NINE_THIRTY).expect(201);
  });

  it('cannot be done twice, and needs the secret', async () => {
    const booking = await booked();

    await booking.cancel('x'.repeat(43)).expect(404);
    await booking.cancel().expect(200);
    await booking.cancel().expect(404);
    await booking.move(TEN).expect(404);
  });
});
