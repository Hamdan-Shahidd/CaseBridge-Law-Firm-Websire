import {
  caseFiltersSchema,
  caseResponseSchema,
  caseSummarySchema,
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
import { CaseEventModel } from '../events.model.js';
import { CaseModel } from '../model.js';

useTestDatabase();

const app = createTestApp({ env: { LOGIN_RATE_LIMIT_MAX: '100' } });

async function list(agent: TestAgent, query = '') {
  const response = await agent.get(`/api/v1/cases${query}`).expect(200);
  return paginatedSchema(caseSummarySchema).parse(data(response));
}
const titles = async (agent: TestAgent, query = '') =>
  (await list(agent, query)).items.map((item) => item.title).sort();

async function threeCases() {
  const zara = await createUser({ role: 'lawyer', name: 'Zara Advocate' });
  const omar = await createUser({ role: 'lawyer', name: 'Omar Counsel' });
  const wall = await seedCase({ lawyer: zara, title: 'Boundary wall', clientName: 'Sana Tariq' });
  const shop = await seedCase({
    lawyer: zara,
    title: 'Rented shop (a+b)',
    court: 'Rent Tribunal, Lahore',
    status: 'on_hold',
  });
  const will = await seedCase({ lawyer: omar, title: 'Family will', court: null });
  await CaseModel.updateOne({ _id: will.record._id }, { courtCaseNumber: 'CS-77/2026' });
  return { zara, omar, wall, shop, will };
}

describe('the case list', () => {
  it('shows Staff and Admins every case, with names', async () => {
    await threeCases();
    const { agent } = await signInAs(app, 'staff');

    const page = await list(agent);

    expect(page.total).toBe(3);
    const wall = page.items.find((item) => item.title === 'Boundary wall');
    expect(wall?.clients.map((c) => c.name)).toEqual(['Sana Tariq']);
    expect(wall?.lawyers.map((l) => l.name)).toEqual(['Zara Advocate']);
  });

  it('shows a Lawyer only the cases assigned to them, whatever they ask for', async () => {
    const { zara, omar } = await threeCases();
    const agent = await signIn(app, zara);

    expect(await titles(agent)).toEqual(['Boundary wall', 'Rented shop (a+b)']);
    expect(await titles(agent, `?lawyerId=${omar.id}`)).toEqual([]);
    expect(await titles(agent, '?q=will')).toEqual([]);
  });

  it('filters by status, court, lawyer and client', async () => {
    const { omar, wall } = await threeCases();
    const { agent } = await signInAs(app, 'admin');

    expect(await titles(agent, '?status=on_hold')).toEqual(['Rented shop (a+b)']);
    expect(await titles(agent, `?court=${encodeURIComponent('civil court, lahore')}`)).toEqual([
      'Boundary wall',
    ]);
    expect(await titles(agent, `?lawyerId=${omar.id}`)).toEqual(['Family will']);
    expect(await titles(agent, `?clientId=${wall.client.id}`)).toEqual(['Boundary wall']);
  });

  it.each([
    ['a title', 'boundary', ['Boundary wall']],
    ['a client name', 'sana', ['Boundary wall']],
    ['a court case number', 'CS-77', ['Family will']],
    ['characters with a special meaning in patterns', '(a+b)', ['Rented shop (a+b)']],
    ['nothing alike', 'zzz', []],
  ])('searches %s', async (_label, q, expected) => {
    await threeCases();
    const { agent } = await signInAs(app, 'staff');

    expect(await titles(agent, `?q=${encodeURIComponent(q)}`)).toEqual(expected);
  });

  it('offers filter choices from the cases the person can see', async () => {
    const { zara } = await threeCases();
    const agent = await signIn(app, zara);

    const response = await agent.get('/api/v1/cases/filters').expect(200);

    const filters = caseFiltersSchema.parse(data(response));
    expect(filters.courts).toEqual(['Civil Court, Lahore', 'Rent Tribunal, Lahore']);
    expect(filters.lawyers.map((l) => l.name)).toEqual(['Zara Advocate']);
    expect(filters.clients).toHaveLength(2);
  });
});

describe('one case', () => {
  it('shows the record and records the view', async () => {
    const { record, id } = await seedCase();
    const { agent } = await signInAs(app, 'staff');

    const response = await agent.get(`/api/v1/cases/${id}`).expect(200);

    const shown = caseResponseSchema.parse(data(response)).case;
    expect(shown).toMatchObject({ caseNumber: record.caseNumber, status: 'open', judge: null });
    expect(await AuditLogModel.countDocuments({ action: 'case.view', entityId: record._id })).toBe(
      1,
    );
  });

  it('is closed to an unassigned Lawyer, and unknown ids are 404', async () => {
    const { id } = await seedCase();
    const { agent } = await signInAs(app, 'lawyer');

    await agent.get(`/api/v1/cases/${id}`).expect(403);
    await agent.get('/api/v1/cases/000000000000000000000001').expect(404);
    expect(await AuditLogModel.countDocuments({ action: 'case.view' })).toBe(0);
  });

  it('lets the assigned Lawyer change details, noting field names only', async () => {
    const { id, lawyer } = await seedCase();
    const agent = await signIn(app, lawyer);

    const response = await agent
      .patch(`/api/v1/cases/${id}`)
      .send({
        judge: 'Justice Example',
        courtCaseNumber: 'CS-1/2026',
        opposingParties: [{ name: 'Bilal Butt' }],
        caseNumber: 'forged',
      })
      .expect(200);

    const shown = caseResponseSchema.parse(data(response)).case;
    expect(shown).toMatchObject({ judge: 'Justice Example', courtCaseNumber: 'CS-1/2026' });
    expect(shown.caseNumber).not.toBe('forged');
    const entry = await AuditLogModel.findOne({ action: 'case.update' }).lean();
    expect(entry?.meta).toEqual({ fields: ['courtCaseNumber', 'judge', 'opposingParties'] });
    expect(await CaseEventModel.countDocuments()).toBe(0);
  });

  it('puts a status change on the timeline and dates the closing', async () => {
    const { id } = await seedCase();
    const { agent } = await signInAs(app, 'staff');

    const closed = await agent.patch(`/api/v1/cases/${id}`).send({ status: 'closed' }).expect(200);
    expect(caseResponseSchema.parse(data(closed)).case.closedAt).not.toBeNull();
    const event = await CaseEventModel.findOne().lean();
    expect(event).toMatchObject({
      type: 'status_changed',
      title: 'closed',
      visibleToClient: true,
    });

    const reopened = await agent.patch(`/api/v1/cases/${id}`).send({ status: 'open' }).expect(200);
    expect(caseResponseSchema.parse(data(reopened)).case.closedAt).toBeNull();
  });

  it('rejects an empty change', async () => {
    const { id } = await seedCase();
    const { agent } = await signInAs(app, 'staff');

    await agent.patch(`/api/v1/cases/${id}`).send({}).expect(400);
  });
});

describe('assigning lawyers', () => {
  it('lets Staff reassign, which moves who can see the case', async () => {
    const { id, lawyer } = await seedCase();
    const other = await createUser({ role: 'lawyer' });
    const { agent } = await signInAs(app, 'staff');
    const before = await signIn(app, lawyer);

    await agent
      .put(`/api/v1/cases/${id}/lawyers`)
      .send({ lawyerIds: [other.id] })
      .expect(200);

    await before.get(`/api/v1/cases/${id}`).expect(403);
    await (await signIn(app, other)).get(`/api/v1/cases/${id}`).expect(200);
    const entry = await AuditLogModel.findOne({ action: 'case.assign' }).lean();
    expect(entry?.meta).toEqual({ lawyerIds: [other.id] });
  });

  it('refuses a Lawyer, an empty list and people who are not active lawyers', async () => {
    const { id, lawyer } = await seedCase();
    const clerk = await createUser({ role: 'staff' });
    const gone = await createUser({ role: 'lawyer', isActive: false });
    const { agent } = await signInAs(app, 'admin');
    const url = `/api/v1/cases/${id}/lawyers`;

    await (
      await signIn(app, lawyer)
    )
      .put(url)
      .send({ lawyerIds: [lawyer.id] })
      .expect(403);
    await agent.put(url).send({ lawyerIds: [] }).expect(400);
    await agent
      .put(url)
      .send({ lawyerIds: [clerk.id] })
      .expect(400);
    await agent
      .put(url)
      .send({ lawyerIds: [gone.id] })
      .expect(400);
  });
});

describe('deactivating a case', () => {
  it('hides it from everyone but an Admin who asks, and stops changes', async () => {
    const { id, lawyer } = await seedCase();
    const admin = (await signInAs(app, 'admin')).agent;
    const staff = (await signInAs(app, 'staff')).agent;
    const assigned = await signIn(app, lawyer);

    await staff.post(`/api/v1/cases/${id}/deactivate`).expect(403);
    await admin.post(`/api/v1/cases/${id}/deactivate`).expect(200);

    expect((await list(staff)).total).toBe(0);
    expect((await list(staff, '?deactivated=true')).total).toBe(0);
    expect((await list(admin, '?deactivated=true')).total).toBe(1);
    await assigned.get(`/api/v1/cases/${id}`).expect(404);
    await admin.get(`/api/v1/cases/${id}`).expect(200);
    const refused = await admin.patch(`/api/v1/cases/${id}`).send({ judge: 'x' }).expect(409);
    expect(errorCode(refused)).toBe('CASE_DEACTIVATED');

    await admin.post(`/api/v1/cases/${id}/reactivate`).expect(200);
    expect((await list(staff)).total).toBe(1);
    expect(await AuditLogModel.countDocuments({ action: 'case.deactivate' })).toBe(1);
    expect(await AuditLogModel.countDocuments({ action: 'case.reactivate' })).toBe(1);
  });
});
