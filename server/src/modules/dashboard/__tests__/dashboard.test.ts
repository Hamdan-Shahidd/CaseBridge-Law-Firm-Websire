import {
  adminDashboardSchema,
  clientDashboardSchema,
  workDashboardSchema,
} from '@casebridge/shared';
import type { Types } from 'mongoose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { data } from '../../../test/booking.js';
import { PDF, seedCase } from '../../../test/cases.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestContext, createUser, signIn, signInAs } from '../../../test/helpers.js';
import { NOW, TODAY, TOMORROW } from '../../../test/hearings.js';
import { addTask } from '../../../test/m8.js';
import { ConsultationModel } from '../../bookings/model.js';
import { EnquiryModel } from '../../enquiries/model.js';

useTestDatabase();

const { app } = createTestContext({
  env: { LOGIN_RATE_LIMIT_MAX: '1000', RATE_LIMIT_MAX: '5000' },
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

const booking = (lawyerId: Types.ObjectId, start: string, name: string) => ({
  lawyerId,
  start: new Date(start),
  end: new Date(new Date(start).getTime() + 30 * 60_000),
  units: [Math.floor(new Date(start).getTime() / (30 * 60_000))],
  mode: 'in_person' as const,
  status: 'confirmed' as const,
  visitor: { name, email: 'v@example.test', phone: '+92 300 1234567' },
  summary: 'A question.',
});

/** Something for every box: for this lawyer's case, and some for another's. */
async function setUp() {
  const mine = await seedCase({ title: 'Mine' });
  const theirs = await seedCase({ title: 'Theirs' });
  const clerk = await signIn(app, await createUser({ role: 'staff' }));
  const client = await signIn(app, mine.clientUser);
  for (const seeded of [mine, theirs]) {
    await clerk
      .post(`/api/v1/cases/${seeded.id}/hearings`)
      .send({ date: TODAY, time: '10:00', purpose: `Today ${seeded.record.title}` })
      .expect(201);
    await addTask(clerk, seeded.id, {
      assigneeId: seeded.lawyer.id,
      dueDate: '2026-11-20',
      title: `Late ${seeded.record.title}`,
    });
  }
  await clerk
    .post(`/api/v1/cases/${mine.id}/hearings`)
    .send({ date: TOMORROW, purpose: 'Tomorrow' })
    .expect(201);
  const asked = await clerk
    .post(`/api/v1/cases/${mine.id}/document-requests`)
    .send({ clientId: mine.client.id, items: [{ label: 'CNIC' }, { label: 'Deed' }] })
    .expect(201);
  const { request } = data<{ request: { id: string; items: { id: string }[] } }>(asked);
  await client
    .post(`/api/v1/portal/document-requests/${request.id}/items/${request.items[0]?.id}/file`)
    .attach('file', PDF, 'cnic.pdf')
    .expect(201);
  await clerk.post(`/api/v1/cases/${mine.id}/messages`).field('body', 'Hello').expect(201);
  await ConsultationModel.create([
    booking(mine.lawyer._id, '2026-11-29T05:00:00Z', 'Soon Visitor'),
    booking(theirs.lawyer._id, '2026-11-30T05:00:00Z', 'Other Visitor'),
    booking(theirs.lawyer._id, '2026-12-10T05:00:00Z', 'Next Month'),
  ]);
  await EnquiryModel.create({
    type: 'family',
    name: 'Asking Person',
    email: 'a@example.test',
    message: 'A question.',
  });
  return { mine, theirs, clerk, client };
}

describe('dashboards', () => {
  it('shows staff the whole office’s day', async () => {
    const f = await setUp();

    const response = await f.clerk.get('/api/v1/dashboard/work').expect(200);

    const page = workDashboardSchema.parse(data(response));
    expect(page.todaysHearings.total).toBe(2);
    expect(page.consultations.total).toBe(3);
    expect(page.overdueTasks.total).toBe(2);
    expect(page.documentsToReview.items.map((item) => item.label)).toEqual(['CNIC']);
    expect(page.newEnquiries.total).toBe(1);
  });

  it('shows a Lawyer their own cases and consultations', async () => {
    const f = await setUp();
    const lawyer = await signIn(app, f.mine.lawyer);

    const response = await lawyer.get('/api/v1/dashboard/work').expect(200);

    const page = workDashboardSchema.parse(data(response));
    expect(page.todaysHearings.items.map((h) => h.caseTitle)).toEqual(['Mine']);
    expect(page.consultations.items.map((c) => c.name)).toEqual(['Soon Visitor']);
    expect(page.overdueTasks.items.map((t) => t.title)).toEqual(['Late Mine']);
    expect(JSON.stringify(page)).not.toContain('Theirs');
  });

  it('gives the Admin three counts', async () => {
    await setUp();
    const { agent } = await signInAs(app, 'admin');

    const response = await agent.get('/api/v1/dashboard/admin').expect(200);

    expect(adminDashboardSchema.parse(data(response))).toEqual({
      openCases: 2,
      consultationsThisMonth: 2,
      newEnquiries: 1,
    });
  });

  it('gives a client their next hearing, documents to send and unread messages', async () => {
    const f = await setUp();

    const response = await f.client.get('/api/v1/portal/dashboard').expect(200);

    const page = clientDashboardSchema.parse(data(response));
    expect(page.nextHearing).toMatchObject({ date: TODAY, caseTitle: 'Mine' });
    expect(page.outstandingDocuments).toMatchObject({ total: 1 });
    expect(page.unreadMessages).toMatchObject({ total: 1 });
    expect(JSON.stringify(page)).not.toContain('Theirs');
  });

  it('keeps each dashboard to its roles', async () => {
    const f = await setUp();
    const lawyer = await signIn(app, f.mine.lawyer);

    await f.client.get('/api/v1/dashboard/work').expect(403);
    await lawyer.get('/api/v1/dashboard/admin').expect(403);
    await lawyer.get('/api/v1/portal/dashboard').expect(403);
  });
});
