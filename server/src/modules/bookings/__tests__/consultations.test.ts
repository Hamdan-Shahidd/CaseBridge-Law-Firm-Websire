import {
  consultationResponseSchema,
  consultationSchema,
  paginatedSchema,
} from '@casebridge/shared';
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
import {
  createTestContext,
  createUser,
  signIn,
  signInAs,
  type TestAgent,
} from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/model.js';

useTestDatabase();

const context = createTestContext({
  env: { BOOKING_RATE_LIMIT_MAX: '1000', LOGIN_RATE_LIMIT_MAX: '100' },
});
const { app, mailer, notifier } = context;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  mailer.sent.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

async function twoLawyers() {
  const first = await createBookableLawyer({ name: 'First Lawyer' });
  const second = await createBookableLawyer({ name: 'Second Lawyer' });
  const mine = await bookSlot(context, first.slug, NINE, { email: 'one@example.test' });
  const other = await bookSlot(context, second.slug, TEN, { email: 'two@example.test' });
  // A hold is not a booking and never appears in the list.
  await holdSlot(app, first.slug, NINE_THIRTY).expect(201);
  return { first, second, mine, other };
}

async function list(agent: TestAgent, query = '') {
  const response = await agent.get(`/api/v1/consultations${query}`).expect(200);
  return paginatedSchema(consultationSchema).parse(data(response));
}

describe('the firm’s list', () => {
  it.each(['staff', 'admin'] as const)('shows %s every booking, soonest first', async (role) => {
    await twoLawyers();
    const { agent } = await signInAs(app, role);

    const page = await list(agent);

    expect(page.items.map((item) => item.lawyerName)).toEqual(['First Lawyer', 'Second Lawyer']);
    expect(page.total).toBe(2);
  });

  it('shows a lawyer only their own, whatever they ask for', async () => {
    const { first, second } = await twoLawyers();
    const agent = await signIn(app, first.user);

    const page = await list(agent, `?lawyerId=${second.user.id}`);

    expect(page.items.map((item) => item.lawyerName)).toEqual(['First Lawyer']);
  });

  it('shows a client only bookings made with their email', async () => {
    await twoLawyers();
    const client = await createUser({ role: 'client', email: 'two@example.test' });
    const agent = await signIn(app, client);

    const page = await list(agent);

    expect(page.items.map((item) => item.visitor.email)).toEqual(['two@example.test']);
  });

  it('filters by lawyer, status and date', async () => {
    const { second } = await twoLawyers();
    const { agent } = await signInAs(app, 'staff');

    expect((await list(agent, `?lawyerId=${second.user.id}`)).total).toBe(1);
    expect((await list(agent, '?status=cancelled')).total).toBe(0);
    expect((await list(agent, '?from=2026-12-02')).total).toBe(0);
    expect((await list(agent, '?from=2026-12-01&to=2026-12-01')).total).toBe(2);
    await agent.get('/api/v1/consultations?status=held').expect(400);
  });
});

describe('one booking', () => {
  it('shows the details and records the view', async () => {
    const { mine } = await twoLawyers();
    const { agent } = await signInAs(app, 'staff');

    const response = await agent.get(`/api/v1/consultations/${mine.id}`).expect(200);

    expect(consultationResponseSchema.parse(data(response)).consultation).toMatchObject({
      summary: VISITOR.summary,
      visitor: { phone: VISITOR.phone },
    });
    expect(JSON.stringify(response.body)).not.toMatch(/Hash/);
    expect(await AuditLogModel.countDocuments({ action: 'consultation.view' })).toBe(1);
  });

  it('is closed to another lawyer and another client', async () => {
    const { mine, second } = await twoLawyers();
    const lawyer = await signIn(app, second.user);
    const { agent: client } = await signInAs(app, 'client');

    await lawyer.get(`/api/v1/consultations/${mine.id}`).expect(403);
    await lawyer.post(`/api/v1/consultations/${mine.id}/cancel`).expect(403);
    await client.get(`/api/v1/consultations/${mine.id}`).expect(403);
  });

  it('answers 404 for an unknown id', async () => {
    const { agent } = await signInAs(app, 'staff');

    await agent.get('/api/v1/consultations/000000000000000000000001').expect(404);
  });
});

describe('cancelling for the firm', () => {
  it('works within 24 hours, frees the time and tells the visitor', async () => {
    const { first, mine } = await twoLawyers();
    await notifier.idle();
    mailer.sent.length = 0;
    // Signed in after the clock moves, so the session has not expired.
    vi.setSystemTime(Date.parse(NINE) - 5 * 60 * 60_000);
    const { agent } = await signInAs(app, 'staff');

    const response = await agent.post(`/api/v1/consultations/${mine.id}/cancel`).expect(200);
    await notifier.idle();

    expect(consultationResponseSchema.parse(data(response)).consultation).toMatchObject({
      status: 'cancelled',
      cancelledBy: 'firm',
    });
    expect(await openStarts(app, first.slug)).toContain(NINE);
    const mail = mailer.sent.find((message) => message.to === 'one@example.test');
    expect(mail?.text).toContain('The office has cancelled');
    expect(mail?.attachments?.[0]?.content).toContain('STATUS:CANCELLED');
    expect(await AuditLogModel.countDocuments({ action: 'consultation.cancel' })).toBe(1);
  });

  it('lets the booked lawyer cancel, and repeating it changes nothing', async () => {
    const { first, mine } = await twoLawyers();
    const agent = await signIn(app, first.user);

    await agent.post(`/api/v1/consultations/${mine.id}/cancel`).expect(200);
    await notifier.idle();
    const sent = mailer.sent.length;
    await agent.post(`/api/v1/consultations/${mine.id}/cancel`).expect(200);
    await notifier.idle();

    expect(mailer.sent).toHaveLength(sent);
  });

  it('is not possible once it has started', async () => {
    const { mine } = await twoLawyers();
    vi.setSystemTime(Date.parse(NINE) + 60_000);
    const { agent } = await signInAs(app, 'admin');

    const response = await agent.post(`/api/v1/consultations/${mine.id}/cancel`).expect(409);

    expect(errorCode(response)).toBe('TOO_LATE_TO_CHANGE');
  });
});
