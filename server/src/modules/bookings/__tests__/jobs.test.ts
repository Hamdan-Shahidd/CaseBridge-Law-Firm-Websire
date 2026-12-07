import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bookSlot,
  createBookableLawyer,
  holdSlot,
  NINE,
  NOW,
  TEN,
  VISITOR,
} from '../../../test/booking.js';
import { useTestDatabase } from '../../../test/db.js';
import { browser, createTestContext, silentLogger } from '../../../test/helpers.js';
import { runDueJobs } from '../../../jobs/run-due-jobs.js';
import { AvailabilityModel } from '../../availability/model.js';
import { ConsultationModel } from '../model.js';

useTestDatabase();

const SECRET = 'jobs-secret-for-tests-that-is-long-enough';
const context = createTestContext({
  env: { BOOKING_RATE_LIMIT_MAX: '1000', JOBS_SECRET: SECRET },
});
const { app, env, mailer, notifier } = context;
const HOURS = 60 * 60_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  mailer.sent.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

const run = async () => {
  const result = await runDueJobs({ env, notifier, logger: silentLogger });
  await notifier.idle();
  return result;
};
const reminders = () =>
  mailer.sent.filter((message) => message.subject.startsWith('Reminder')).length;
const hoursBefore = (start: string, hours: number) =>
  vi.setSystemTime(Date.parse(start) - hours * HOURS);

describe('reminders', () => {
  it('sends one 24 hours before, however many runs overlap', async () => {
    const { slug } = await createBookableLawyer();
    await bookSlot(context, slug);
    mailer.sent.length = 0;

    hoursBefore(NINE, 25);
    await run();
    expect(reminders()).toBe(0);

    hoursBefore(NINE, 23);
    await Promise.all([run(), run(), run()]);
    await run();

    expect(reminders()).toBe(1);
    const mail = mailer.sent[0];
    expect(mail?.to).toBe(VISITOR.email);
    expect(mail?.text).toContain('09:00 to 09:30');
  });

  it('sends none for a booking made within 24 hours', async () => {
    const { slug, user } = await createBookableLawyer();
    await AvailabilityModel.updateOne(
      { lawyerId: user._id },
      { weeklyHours: [{ day: 5, start: '14:00', end: '15:00' }] },
    );
    await bookSlot(context, slug, '2026-11-27T09:00:00.000Z');
    mailer.sent.length = 0;

    await run();

    expect(reminders()).toBe(0);
  });

  it('follows a booking to its new time', async () => {
    const { slug } = await createBookableLawyer();
    const { id, token } = await bookSlot(context, slug);
    await browser(app)
      .patch(`/api/v1/public/bookings/${id}/reschedule`)
      .send({ token, start: '2026-12-08T04:00:00.000Z' })
      .expect(200);
    mailer.sent.length = 0;

    hoursBefore(NINE, 23);
    await run();
    expect(reminders()).toBe(0);

    hoursBefore('2026-12-08T04:00:00.000Z', 23);
    await run();
    expect(reminders()).toBe(1);
  });

  it('sends none for a cancelled booking, or once the start has passed', async () => {
    const { slug } = await createBookableLawyer();
    const cancelled = await bookSlot(context, slug);
    await bookSlot(context, slug, TEN, { email: 'late@example.test' });
    await browser(app)
      .post(`/api/v1/public/bookings/${cancelled.id}/cancel`)
      .send({ token: cancelled.token })
      .expect(200);
    mailer.sent.length = 0;

    vi.setSystemTime(Date.parse(TEN) + HOURS);
    await run();

    expect(reminders()).toBe(0);
  });
});

describe('lapsed holds', () => {
  it('marks them expired', async () => {
    const { slug } = await createBookableLawyer();
    await holdSlot(app, slug).expect(201);

    expect(await run()).toMatchObject({ expiredHolds: 0 });
    vi.setSystemTime(Date.now() + 11 * 60_000);

    expect(await run()).toMatchObject({ expiredHolds: 1 });
    expect(await ConsultationModel.countDocuments({ status: 'expired' })).toBe(1);
  });
});

describe('POST /internal/jobs/run', () => {
  const URL = '/internal/jobs/run';

  it('runs the jobs for the holder of the secret, without an Origin', async () => {
    const response = await request(app).post(URL).set('x-jobs-secret', SECRET).expect(200);

    expect(response.body).toEqual({
      data: { expiredHolds: 0, expiredPayments: 0, reminders: 0, hearingReminders: 0 },
    });
  });

  it('refuses a missing or wrong secret', async () => {
    await request(app).post(URL).expect(401);
    await request(app).post(URL).set('x-jobs-secret', 'wrong').expect(401);
  });

  it('does not exist when no secret is configured', async () => {
    const unset = createTestContext().app;

    await request(unset).post(URL).set('x-jobs-secret', SECRET).expect(404);
  });
});
