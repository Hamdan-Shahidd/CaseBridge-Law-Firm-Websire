/** The five reports, from made-up records. */
import type { Reports } from '@casebridge/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { data } from '../../../test/booking.js';
import { seedCase } from '../../../test/cases.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestContext, createUser, signInAs } from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/model.js';
import { TimeEntryModel } from '../../billing/model.js';
import { ConsultationModel } from '../../bookings/model.js';
import { HearingModel } from '../../hearings/model.js';
import { IntakeModel } from '../../intakes/model.js';
import { PaymentModel } from '../../payments/model.js';
import { TaskModel } from '../../tasks/model.js';

useTestDatabase();

const { app } = createTestContext();
const NOW = new Date('2026-12-03T05:00:00Z'); // A Thursday.

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

async function seed() {
  const lawyer = await createUser({ role: 'lawyer', name: 'Busy Lawyer' });
  const open = await seedCase({ lawyer, status: 'open' });
  await seedCase({ lawyer, status: 'on_hold' });
  await seedCase({ lawyer, status: 'closed' });
  const hearing = {
    caseId: open.record._id,
    purpose: 'Arguments',
    createdBy: lawyer._id,
    startsAt: NOW,
    time: null,
  };
  await HearingModel.create({ ...hearing, date: '2026-12-07' });
  await HearingModel.create({ ...hearing, date: '2026-11-30' });
  await HearingModel.create({ ...hearing, date: '2026-12-01', status: 'cancelled' });
  const task = { caseId: open.record._id, assigneeId: lawyer._id, rank: 1, createdBy: lawyer._id };
  await TaskModel.create({ ...task, title: 'Late', dueDate: '2026-12-01' });
  await TaskModel.create({ ...task, title: 'Later', dueDate: '2027-01-01' });
  await TaskModel.create({ ...task, title: 'Done', dueDate: '2026-12-01', status: 'done' });
  await TimeEntryModel.create({
    caseId: open.record._id,
    userId: lawyer._id,
    date: '2026-12-01',
    minutes: 75,
    description: 'Work',
  });

  const payment = { kind: 'invoice' as const, payer: { name: 'P', email: 'p@example.test' } };
  // 20:00 UTC on 30 November is already December in Pakistan.
  await PaymentModel.create({
    ...payment,
    provider: 'safepay',
    status: 'paid',
    amount: 300_000,
    paidAt: new Date('2026-11-30T20:00:00Z'),
  });
  await PaymentModel.create({
    ...payment,
    provider: 'demo',
    status: 'refunded',
    amount: 100_000,
    paidAt: new Date('2026-11-10T05:00:00Z'),
    refundedAt: new Date('2026-12-02T05:00:00Z'),
  });

  const consultation = {
    lawyerId: lawyer._id,
    mode: 'online' as const,
    status: 'confirmed' as const,
    units: [1],
    end: NOW,
  };
  const became = await ConsultationModel.create({
    ...consultation,
    start: new Date('2026-10-01T05:00:00Z'),
  });
  await ConsultationModel.create({
    ...consultation,
    units: [2],
    start: new Date('2026-10-02T05:00:00Z'),
  });
  await IntakeModel.create({
    source: { type: 'consultation', id: became._id },
    client: { name: 'Someone' },
    caseType: 'property',
    caseId: open.record._id,
    createdBy: lawyer._id,
  });
}

describe('reports', () => {
  it('counts cases, hearings, work, money and conversion', async () => {
    await seed();
    const { agent } = await signInAs(app, 'staff');
    const { reports } = data<{ reports: Reports }>(await agent.get('/api/v1/reports').expect(200));

    expect(reports.casesByStatus).toEqual([
      { status: 'open', count: 1 },
      { status: 'on_hold', count: 1 },
      { status: 'closed', count: 1 },
    ]);
    const weeks = new Map(reports.hearingsByWeek.map((week) => [week.weekStart, week.count]));
    expect(reports.hearingsByWeek).toHaveLength(13);
    expect([weeks.get('2026-11-30'), weeks.get('2026-12-07')]).toEqual([1, 1]);
    expect(reports.workload.find((row) => row.name === 'Busy Lawyer')).toMatchObject({
      openCases: 2,
      upcomingHearings: 1,
      openTasks: 2,
      overdueTasks: 1,
      minutes: 75,
    });
    expect(reports.revenueByMonth).toHaveLength(12);
    expect(reports.revenueByMonth.slice(-2)).toEqual([
      { month: '2026-11', received: 100_000, refunded: 0, demo: 100_000 },
      { month: '2026-12', received: 300_000, refunded: 100_000, demo: 0 },
    ]);
    expect(reports.conversion).toEqual({ consultations: 2, becameCases: 1 });
    expect(await AuditLogModel.countDocuments({ action: 'report.view' })).toBe(1);
  });

  it('is for Staff and Admins', async () => {
    const { agent } = await signInAs(app, 'lawyer');
    await agent.get('/api/v1/reports').expect(403);
  });
});
