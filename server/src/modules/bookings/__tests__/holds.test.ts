import { holdResultSchema } from '@casebridge/shared';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { Express } from 'express';
import request from 'supertest';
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
  type Held,
} from '../../../test/booking.js';
import { useTestDatabase } from '../../../test/db.js';
import { browser, createTestContext, TRUSTED_ORIGIN } from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/model.js';
import { AvailabilityModel } from '../../availability/model.js';
import { ConsultationModel } from '../model.js';

useTestDatabase();

const context = createTestContext({ env: { BOOKING_RATE_LIMIT_MAX: '1000' } });
const { app } = context;
const MINUTES = 60_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
});

/** A real listening server, so that parallel requests truly overlap. */
async function listen(target: Express) {
  const server = target.listen(0);
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  return {
    send: (method: string, path: string, body: unknown) =>
      fetch(`http://127.0.0.1:${port}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', Origin: TRUSTED_ORIGIN },
        body: JSON.stringify(body),
      }),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

const codeOf = async (response: Response) =>
  ((await response.json()) as { error?: { code: string } }).error?.code;

describe('parallel requests for one slot', () => {
  it('gives exactly 1 of 20 simultaneous holds the slot', async () => {
    const { slug } = await createBookableLawyer();
    const server = await listen(app);

    const responses = await Promise.all(
      Array.from({ length: 20 }, () =>
        server.send('POST', '/api/v1/public/bookings/hold', {
          lawyerSlug: slug,
          start: NINE,
          mode: 'in_person',
        }),
      ),
    );
    await server.close();

    const won = responses.filter((response) => response.status === 201);
    const lost = responses.filter((response) => response.status === 409);
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(19);
    expect(await Promise.all(lost.map(codeOf))).toEqual(Array(19).fill('SLOT_TAKEN'));
    expect(await ConsultationModel.countDocuments()).toBe(1);
  });

  it('lets exactly 1 of 20 bookings move into the same free slot', async () => {
    const { slug, user } = await createBookableLawyer();
    // 08:00 to 20:00 gives 24 half-hour slots: 20 to book and one to fight over.
    await AvailabilityModel.updateOne(
      { lawyerId: user._id },
      { weeklyHours: [{ day: 2, start: '08:00', end: '20:00' }] },
    );
    const starts = await openStarts(app, slug);
    const target = starts[20] as string;
    const bookings: { id: string; token: string }[] = [];
    for (const [index, start] of starts.slice(0, 20).entries()) {
      bookings.push(await bookSlot(context, slug, start, { email: `v${index}@example.test` }));
    }
    const server = await listen(app);

    const responses = await Promise.all(
      bookings.map(({ id, token }) =>
        server.send('PATCH', `/api/v1/public/bookings/${id}/reschedule`, { token, start: target }),
      ),
    );
    await server.close();

    expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
    expect(responses.filter((response) => response.status === 409)).toHaveLength(19);
    expect(await ConsultationModel.countDocuments({ start: new Date(target) })).toBe(1);
    expect(await ConsultationModel.countDocuments({ status: 'confirmed' })).toBe(20);
  });
});

describe('holding a slot', () => {
  it('keeps the slot for 10 minutes and stores no personal data or raw secret', async () => {
    const { slug } = await createBookableLawyer();

    const response = await holdSlot(app, slug).expect(201);

    const { booking, holdToken } = holdResultSchema.parse(data(response));
    expect(booking).toMatchObject({ start: NINE, end: NINE_THIRTY });
    expect(Date.parse(booking.holdExpiresAt) - NOW.getTime()).toBe(10 * MINUTES);
    expect(JSON.stringify(response.body)).not.toMatch(/Hash/);
    const stored = await ConsultationModel.findById(booking.id).lean();
    expect(stored).toMatchObject({ status: 'held' });
    expect(stored?.visitor).toBeUndefined();
    expect(stored?.holdTokenHash).not.toBe(holdToken);
    expect(await openStarts(app, slug)).not.toContain(NINE);
    expect(await AuditLogModel.countDocuments({ action: 'consultation.hold' })).toBe(1);
  });

  it('says the slot was just taken', async () => {
    const { slug } = await createBookableLawyer();
    await holdSlot(app, slug).expect(201);

    const response = await holdSlot(app, slug).expect(409);

    expect(errorCode(response)).toBe('SLOT_TAKEN');
  });

  it('frees a lapsed hold at once, without waiting for the clean-up', async () => {
    const { slug } = await createBookableLawyer();
    const first = data<Held>(await holdSlot(app, slug).expect(201));

    vi.setSystemTime(Date.now() + 11 * MINUTES);

    expect(await openStarts(app, slug)).toContain(NINE);
    await holdSlot(app, slug).expect(201);
    const old = await ConsultationModel.findById(first.booking.id).lean();
    expect(old?.status).toBe('expired');
  });

  it('refuses a 60-minute slot that overlaps a 30-minute booking', async () => {
    const { slug, user } = await createBookableLawyer();
    await bookSlot(context, slug, NINE_THIRTY);
    await AvailabilityModel.updateOne({ lawyerId: user._id }, { slotMinutes: 60 });

    const response = await holdSlot(app, slug, NINE).expect(409);

    expect(errorCode(response)).toBe('SLOT_TAKEN');
    await holdSlot(app, slug, TEN).expect(201);
  });

  it('lets two lawyers be booked at the same time', async () => {
    const first = await createBookableLawyer();
    const second = await createBookableLawyer();

    await holdSlot(app, first.slug).expect(201);
    await holdSlot(app, second.slug).expect(201);
  });

  it.each([
    ['a time outside working hours', { start: '2026-12-01T15:00:00.000Z' }],
    ['a time between slots', { start: '2026-12-01T04:15:00.000Z' }],
    ['a time in the past', { start: '2026-11-24T04:00:00.000Z' }],
    ['a time beyond 60 days', { start: '2027-02-09T04:00:00.000Z' }],
  ])('refuses %s', async (_label, change) => {
    const { slug } = await createBookableLawyer();

    const response = await holdSlot(app, slug, change.start).expect(409);

    expect(errorCode(response)).toBe('SLOT_UNAVAILABLE');
    expect(await ConsultationModel.countDocuments()).toBe(0);
  });

  it('refuses a way of meeting the lawyer does not offer', async () => {
    const { slug } = await createBookableLawyer({ modes: ['in_person'] });

    const response = await holdSlot(app, slug, NINE, { mode: 'online' }).expect(409);

    expect(errorCode(response)).toBe('SLOT_UNAVAILABLE');
  });

  it('answers 404 for an unlisted lawyer and 400 for bad input', async () => {
    const hidden = await createBookableLawyer({ isPublished: false });

    await holdSlot(app, hidden.slug).expect(404);
    await browser(app).post('/api/v1/public/bookings/hold').send({}).expect(400);
  });

  it('releases a hold the visitor gave up, only with its secret', async () => {
    const { slug } = await createBookableLawyer();
    const { booking, holdToken } = data<Held>(await holdSlot(app, slug).expect(201));
    const url = `/api/v1/public/bookings/${booking.id}/release`;

    await browser(app)
      .post(url)
      .send({ holdToken: 'x'.repeat(43) })
      .expect(404);
    await browser(app).post(url).send({ holdToken }).expect(200);

    expect(await openStarts(app, slug)).toContain(NINE);
    await holdSlot(app, slug).expect(201);
  });

  it('limits how often one address may hold slots', async () => {
    const limited = createTestContext({ env: { BOOKING_RATE_LIMIT_MAX: '2' } }).app;
    const { slug } = await createBookableLawyer();

    await holdSlot(limited, slug).expect(201);
    await holdSlot(limited, slug).expect(409);
    await holdSlot(limited, slug, TEN).expect(429);
    // Reading open times is not limited this way.
    await request(limited).get(`/api/v1/public/lawyers/${slug}/slots?from=2026-12-01`).expect(200);
  });
});
