import {
  caseEventResponseSchema,
  caseEventSchema,
  caseNoteResponseSchema,
  caseNoteSchema,
  paginatedSchema,
} from '@casebridge/shared';
import { describe, expect, it } from 'vitest';
import { data, errorCode } from '../../../test/booking.js';
import { seedCase } from '../../../test/cases.js';
import { useTestDatabase } from '../../../test/db.js';
import {
  createTestApp,
  createUser,
  signIn,
  signInAs,
  type TestAgent,
} from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/model.js';
import { EnquiryModel } from '../../enquiries/model.js';
import { CaseEventModel } from '../events.model.js';
import { CaseModel } from '../model.js';

useTestDatabase();

const app = createTestApp({ env: { LOGIN_RATE_LIMIT_MAX: '100' } });
const audits = (action: string) => AuditLogModel.countDocuments({ action });

async function setUp() {
  const seeded = await seedCase();
  const agent = await signIn(app, seeded.lawyer);
  const base = `/api/v1/cases/${seeded.id}`;
  const events = async (who: TestAgent = agent) =>
    paginatedSchema(caseEventSchema).parse(data(await who.get(`${base}/timeline`).expect(200)))
      .items;
  const notes = async (who: TestAgent = agent) =>
    paginatedSchema(caseNoteSchema).parse(data(await who.get(`${base}/notes`).expect(200))).items;
  return { ...seeded, agent, base, events, notes };
}

const FILED = { type: 'filed', title: 'Plaint filed', date: '2026-11-20' };

describe('the timeline', () => {
  it('starts with the opening of the case', async () => {
    const lawyer = await createUser({ role: 'lawyer' });
    const agent = await signIn(app, lawyer);
    const enquiry = await EnquiryModel.create({
      type: 'property',
      name: 'Sana',
      email: 'sana@example.test',
      message: 'A question about a wall.',
    });
    const created = await agent
      .post('/api/v1/intakes')
      .send({
        source: { type: 'enquiry', id: enquiry.id },
        client: { name: 'Sana Tariq', email: 'sana@example.test' },
        caseType: 'property',
      })
      .expect(201);
    const intake = data<{ intake: { id: string } }>(created).intake;
    const checked = data<{ intake: { conflictCheckedAt: string } }>(
      await agent.post(`/api/v1/intakes/${intake.id}/conflict-check`).expect(200),
    ).intake;
    await agent
      .patch(`/api/v1/intakes/${intake.id}/decision`)
      .send({ decision: 'no_conflict', checkedAt: checked.conflictCheckedAt })
      .expect(200);

    await agent
      .post(`/api/v1/intakes/${intake.id}/open-case`)
      .send({ title: 'Wall', lawyerIds: [lawyer.id] })
      .expect(201);

    const opened = await CaseModel.findOne().lean();
    const event = await CaseEventModel.findOne({ caseId: opened?._id }).lean();
    expect(event).toMatchObject({ type: 'case_opened', visibleToClient: true });
  });

  it('records the firm’s events, internal unless ticked, newest date first', async () => {
    const { agent, base, events, lawyer } = await setUp();

    const first = await agent.post(`${base}/events`).send(FILED).expect(201);
    await agent
      .post(`${base}/events`)
      .send({
        type: 'order_passed',
        title: 'Interim order',
        date: '2026-11-25',
        visibleToClient: true,
      })
      .expect(201);

    expect(caseEventResponseSchema.parse(data(first)).event).toMatchObject({
      visibleToClient: false,
      manual: true,
      createdByName: lawyer.name,
      date: '2026-11-19T19:00:00.000Z',
    });
    expect((await events()).map((event) => event.title)).toEqual(['Interim order', 'Plaint filed']);
    expect(await audits('case.event.create')).toBe(2);
    expect(await audits('case.timeline.view')).toBe(1);
  });

  it('refuses system types and bad input', async () => {
    const { agent, base } = await setUp();

    await agent
      .post(`${base}/events`)
      .send({ ...FILED, type: 'case_opened' })
      .expect(400);
    await agent
      .post(`${base}/events`)
      .send({ ...FILED, title: '' })
      .expect(400);
    await agent
      .post(`${base}/events`)
      .send({ ...FILED, date: '2026-02-30' })
      .expect(400);
  });

  it('hides a manual event but never a system one', async () => {
    const { agent, base, events, record } = await setUp();
    const added = caseEventResponseSchema.parse(
      data(await agent.post(`${base}/events`).send(FILED).expect(201)),
    ).event;
    const system = await CaseEventModel.create({
      caseId: record._id,
      type: 'case_opened',
      date: new Date(),
    });

    await agent.post(`/api/v1/case-events/${added.id}/hide`).expect(200);
    const refused = await agent.post(`/api/v1/case-events/${system.id}/hide`).expect(409);

    expect(errorCode(refused)).toBe('SYSTEM_EVENT');
    expect((await events()).map((event) => event.type)).toEqual(['case_opened']);
    // Nothing is deleted.
    expect(await CaseEventModel.countDocuments()).toBe(2);
    expect(await audits('case.event.hide')).toBe(1);
  });
});

describe('internal notes', () => {
  it('are added and listed newest first, and each reading is recorded', async () => {
    const { agent, base, notes, lawyer } = await setUp();

    const added = await agent.post(`${base}/notes`).send({ body: 'First note.' }).expect(201);
    await agent.post(`${base}/notes`).send({ body: 'Second note.' }).expect(201);

    expect(caseNoteResponseSchema.parse(data(added)).note).toMatchObject({
      authorName: lawyer.name,
      mayHide: true,
    });
    expect((await notes()).map((note) => note.body)).toEqual(['Second note.', 'First note.']);
    expect(await audits('case.notes.view')).toBe(1);
    expect(await audits('case.note.create')).toBe(2);
    await agent.post(`${base}/notes`).send({ body: ' ' }).expect(400);
  });

  it('may be hidden by their author or an Admin only', async () => {
    const { agent, base, notes } = await setUp();
    const add = async () =>
      caseNoteResponseSchema.parse(
        data(await agent.post(`${base}/notes`).send({ body: 'A note.' }).expect(201)),
      ).note.id;
    const [first, second] = [await add(), await add()];
    const staff = (await signInAs(app, 'staff')).agent;
    const admin = (await signInAs(app, 'admin')).agent;

    expect((await notes(staff)).every((note) => !note.mayHide)).toBe(true);
    await staff.post(`/api/v1/case-notes/${first}/hide`).expect(403);
    await agent.post(`/api/v1/case-notes/${first}/hide`).expect(200);
    await admin.post(`/api/v1/case-notes/${second}/hide`).expect(200);

    expect(await notes()).toEqual([]);
    expect(await audits('case.note.hide')).toBe(2);
  });
});
