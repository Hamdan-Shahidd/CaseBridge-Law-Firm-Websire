import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { useTestDatabase } from '../../test/db.js';
import { createTestContext, TRUSTED_ORIGIN } from '../../test/helpers.js';
import { addDaysToDate, karachiDate } from '../../lib/time.js';
import { InvoiceModel } from '../../modules/billing/model.js';
import { CaseModel } from '../../modules/cases/model.js';
import { DocumentRequestModel } from '../../modules/checklists/model.js';
import { ConsultationModel } from '../../modules/bookings/model.js';
import { HearingModel } from '../../modules/hearings/model.js';
import { IntakeModel } from '../../modules/intakes/model.js';
import { MessageModel } from '../../modules/messages/model.js';
import { NotificationModel } from '../../modules/notify/model.js';
import { TaskModel } from '../../modules/tasks/model.js';
import { UserModel } from '../../modules/users/model.js';
import { demoEmail, LAWYERS, TEAM } from '../demo/people.js';
import { DEFAULT_PASSWORD, SEED_LIMITS, seedDemo } from '../demo/seed.js';

useTestDatabase();

const { env, app } = createTestContext({ env: SEED_LIMITS });

describe('the demo firm', () => {
  it('fills the app with a made-up firm, once', { timeout: 300_000 }, async () => {
    const first = await seedDemo({ env });
    const today = karachiDate(new Date());

    expect(first.alreadySeeded).toBe(false);
    const users = await UserModel.find({}, { role: 1, email: 1 }).lean();
    const count = (role: string) => users.filter((user) => user.role === role).length;
    expect([count('lawyer'), count('staff'), count('admin'), count('client')]).toEqual([
      5, 2, 1, 20,
    ]);
    expect(users.every((user) => user.email.endsWith('.test'))).toBe(true);
    const invoices = await InvoiceModel.find({}, { status: 1 }).lean();
    expect(invoices.map((item) => item.status).sort()).toEqual(['issued', 'paid', 'paid']);

    const cases = await CaseModel.find().lean();
    expect(cases).toHaveLength(15);
    expect(cases.filter((c) => c.status === 'open')).toHaveLength(12);
    expect(new Set(cases.map((c) => c.type))).toEqual(new Set(['family', 'property', 'corporate']));

    // Hearings are in the next six weeks, two of them today, and a few were moved.
    const hearings = await HearingModel.find({ status: 'scheduled' }).lean();
    const last = addDaysToDate(today, 49);
    expect(hearings.every((h) => h.date >= today && h.date <= last)).toBe(true);
    expect(hearings.filter((h) => h.date === today).length).toBeGreaterThanOrEqual(2);
    expect(
      await HearingModel.countDocuments({ 'history.0': mongoose.trusted({ $exists: true }) }),
    ).toBe(3);

    const tasks = await TaskModel.find().lean();
    expect(tasks.some((t) => t.status === 'todo' && t.dueDate < today)).toBe(true);
    expect(tasks.some((t) => t.status === 'done')).toBe(true);

    const items = (await DocumentRequestModel.find().lean()).flatMap((r) =>
      r.items.map((i) => i.status),
    );
    expect(new Set(items)).toEqual(new Set(['requested', 'submitted', 'accepted', 'rejected']));
    expect(await MessageModel.countDocuments()).toBeGreaterThanOrEqual(5);
    expect(await ConsultationModel.countDocuments({ status: 'confirmed' })).toBe(8);

    // An intake with a possible conflict waits for a Lawyer, and one conflict has been found.
    const intakes = await IntakeModel.find({ caseId: null }).lean();
    expect(intakes.some((i) => i.status === 'conflict')).toBe(true);
    expect(intakes.some((i) => i.conflictHits.length > 0 && i.status !== 'conflict')).toBe(true);
    // Email is stored in the delivery log, not delivered.
    expect(await NotificationModel.countDocuments()).toBeGreaterThan(50);

    // The same password opens each kind of account.
    for (const email of [
      TEAM.admin.email,
      TEAM.clerk.email,
      LAWYERS.ayesha.email,
      demoEmail('Muhammad Aslam'),
      demoEmail('Omar Farid'),
    ]) {
      const response = await request(app)
        .post('/api/v1/auth/login')
        .set('Origin', TRUSTED_ORIGIN)
        .send({ email, password: DEFAULT_PASSWORD });
      expect(response.status, email).toBe(200);
    }

    // A second run changes nothing.
    const before = await CaseModel.countDocuments();
    expect((await seedDemo({ env })).alreadySeeded).toBe(true);
    expect(await CaseModel.countDocuments()).toBe(before);
  });
});
