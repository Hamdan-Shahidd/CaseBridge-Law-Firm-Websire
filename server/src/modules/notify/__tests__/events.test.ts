/**
 * The spec's M9 check: every event it lists sends exactly one email to each person it concerns,
 * however often the jobs run, and a failed send is retried and logged.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runDueJobs } from '../../../jobs/run-due-jobs.js';
import { bookSlot, createBookableLawyer, data, NOW } from '../../../test/booking.js';
import { PDF, seedCase } from '../../../test/cases.js';
import { useTestDatabase } from '../../../test/db.js';
import {
  createTestContext,
  createUser,
  MINUTE,
  signIn,
  signInAs,
  silentLogger,
} from '../../../test/helpers.js';
import { EnquiryModel } from '../../enquiries/model.js';
import { NotificationModel } from '../model.js';

useTestDatabase();

const context = createTestContext({
  env: { LOGIN_RATE_LIMIT_MAX: '1000', RATE_LIMIT_MAX: '5000' },
});
const { app, env, mailer, notifier } = context;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  mailer.sent.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
});

/** How many emails of each kind went to each address. */
async function tally() {
  await notifier.idle();
  const counts: Record<string, number> = {};
  for (const record of await NotificationModel.find().lean()) {
    const key = `${record.type} ${record.to}`;
    counts[key] = (counts[key] ?? 0) + 1;
    expect(record.deliveryStatus).toBe('sent');
  }
  expect(mailer.sent).toHaveLength(Object.values(counts).reduce((a, b) => a + b, 0));
  return counts;
}

/** The jobs as they run at this instant, twice at once. */
const jobs = (at: string) =>
  Promise.all([1, 2].map(() => runDueJobs({ env, notifier, logger: silentLogger }, new Date(at))));

describe('each event in the spec', () => {
  it('booking: one confirmation each, and one reminder', async () => {
    const { slug, user } = await createBookableLawyer();
    await bookSlot(context, slug);
    await jobs('2026-11-30T05:00:00Z');
    await jobs('2026-11-30T05:10:00Z');

    expect(await tally()).toEqual({
      'booking-confirmed sana@example.test': 1,
      [`lawyer-booking ${user.email}`]: 1,
      'booking-reminder sana@example.test': 1,
    });
  });

  it('portal invite: one when a case is opened for a new client', async () => {
    const { agent: staff } = await signInAs(app, 'staff');
    const lawyerUser = await createUser({ role: 'lawyer' });
    const lawyer = await signIn(app, lawyerUser);
    const email = 'new.client@example.test';
    const enquiry = await EnquiryModel.create({
      type: 'property',
      name: 'Naya Client',
      email,
      message: 'A question about a plot.',
    });
    const created = await staff
      .post('/api/v1/intakes')
      .send({
        source: { type: 'enquiry', id: enquiry.id },
        client: { name: 'Naya Client', aliases: [], email },
        opposingParties: [],
        caseType: 'property',
        facts: '',
      })
      .expect(201);
    const { id } = data<{ intake: { id: string } }>(created).intake;
    const checked = await staff.post(`/api/v1/intakes/${id}/conflict-check`).expect(200);
    const { conflictCheckedAt } = data<{ intake: { conflictCheckedAt: string } }>(checked).intake;
    await lawyer
      .patch(`/api/v1/intakes/${id}/decision`)
      .send({ decision: 'no_conflict', note: '', checkedAt: conflictCheckedAt })
      .expect(200);
    await staff
      .post(`/api/v1/intakes/${id}/open-case`)
      .send({ title: 'Matter', lawyerIds: [lawyerUser.id] })
      .expect(201);

    expect(await tally()).toEqual({ [`invite ${email}`]: 1 });
  });

  it('hearings: one when set, one when moved and one reminder to each side', async () => {
    const seeded = await seedCase();
    const lawyer = await signIn(app, seeded.lawyer);
    const added = await lawyer
      .post(`/api/v1/cases/${seeded.id}/hearings`)
      .send({ date: '2026-12-03', time: '10:00', purpose: 'Arguments' })
      .expect(201);
    const { id } = data<{ hearing: { id: string } }>(added).hearing;
    await lawyer
      .post(`/api/v1/hearings/${id}/reschedule`)
      .send({ date: '2026-12-02', time: '10:00', reason: 'Leave', sequence: 0 })
      .expect(200);
    await jobs('2026-12-01T05:00:00Z');
    await jobs('2026-12-01T05:10:00Z');

    const to = seeded.clientUser.email;
    expect(await tally()).toEqual({
      [`hearing-scheduled ${to}`]: 1,
      [`hearing-changed ${to}`]: 1,
      [`hearing-reminder ${to}`]: 1,
      [`lawyer-hearing-reminder ${seeded.lawyer.email}`]: 1,
    });
  });

  it('documents, messages and tasks: one email each', async () => {
    const seeded = await seedCase();
    const lawyer = await signIn(app, seeded.lawyer);
    const client = await signIn(app, seeded.clientUser);
    const asked = await lawyer
      .post(`/api/v1/cases/${seeded.id}/document-requests`)
      .send({ clientId: seeded.client.id, items: [{ label: 'CNIC copy' }] })
      .expect(201);
    const { request } = data<{ request: { id: string; items: { id: string }[] } }>(asked);
    const item = `${request.id}/items/${request.items[0]?.id}`;
    const uploaded = await client
      .post(`/api/v1/portal/document-requests/${item}/file`)
      .attach('file', PDF, 'cnic.pdf')
      .expect(201);
    expect(uploaded.status).toBe(201);
    const view = await lawyer.get(`/api/v1/cases/${seeded.id}/document-requests`).expect(200);
    const documentId = data<{ items: { items: { file: { documentId: string } }[] }[] }>(view)
      .items[0]?.items[0]?.file.documentId;
    await lawyer
      .patch(`/api/v1/document-requests/${item}`)
      .send({ action: 'reject', documentId, reason: 'Blurred.' })
      .expect(200);
    await client.post(`/api/v1/cases/${seeded.id}/messages`).field('body', 'Hello').expect(201);
    await lawyer.post(`/api/v1/cases/${seeded.id}/messages`).field('body', 'Reply').expect(201);
    await lawyer
      .post(`/api/v1/cases/${seeded.id}/tasks`)
      .send({ title: 'Task', assigneeId: seeded.lawyer.id, dueDate: '2026-12-01' })
      .expect(201);

    const to = seeded.clientUser.email;
    const own = seeded.lawyer.email;
    expect(await tally()).toEqual({
      [`documents-requested ${to}`]: 1,
      [`document-rejected ${to}`]: 1,
      [`new-message ${own}`]: 1,
      [`new-message ${to}`]: 1,
      [`task-assigned ${own}`]: 1,
    });
  });

  it('a failed send is logged for the Admin, retried and delivered once', async () => {
    const seeded = await seedCase();
    const client = await signIn(app, seeded.clientUser);
    const { agent: admin } = await signInAs(app, 'admin');
    const log = async () => {
      const response = await admin.get('/api/v1/admin/notifications?type=new-message').expect(200);
      return data<{ items: Record<string, unknown>[] }>(response).items;
    };
    mailer.failNext(1);
    await client.post(`/api/v1/cases/${seeded.id}/messages`).field('body', 'Hello').expect(201);
    await notifier.idle();

    expect(await log()).toEqual([
      expect.objectContaining({
        status: 'pending',
        attempts: 1,
        lastError: 'SMTP connection refused',
      }),
    ]);
    vi.setSystemTime(new Date(NOW.getTime() + MINUTE + 1000));
    await notifier.processOutbox();

    expect(await log()).toEqual([expect.objectContaining({ status: 'sent', attempts: 2 })]);
    expect(mailer.sent).toHaveLength(1);
  });
});
