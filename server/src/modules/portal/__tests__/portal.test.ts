import {
  paginatedSchema,
  portalCaseDetailSchema,
  portalCaseSchema,
  portalCaseSummarySchema,
} from '@casebridge/shared';
import { describe, expect, it } from 'vitest';
import { data } from '../../../test/booking.js';
import { PNG, seedCase, upload } from '../../../test/cases.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestApp, signIn, signInAs } from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/model.js';
import { CaseModel } from '../../cases/model.js';
import { CaseDocumentModel } from '../../documents/model.js';

useTestDatabase();

const app = createTestApp({ env: { LOGIN_RATE_LIMIT_MAX: '100' } });

describe('a client’s cases', () => {
  it('lists only their own', async () => {
    const mine = await seedCase({ title: 'Mine' });
    await seedCase({ title: 'Someone else’s' });
    const agent = await signIn(app, mine.clientUser);

    const response = await agent.get('/api/v1/portal/cases').expect(200);

    const page = paginatedSchema(portalCaseSummarySchema).parse(data(response));
    expect(page.items.map((item) => item.title)).toEqual(['Mine']);
    expect(page.items[0]?.lawyers).toEqual([mine.lawyer.name]);
    expect(JSON.stringify(response.body)).not.toMatch(/lawyerIds|clientIds|opposing|judge/i);
  });

  it('puts open cases first, each with its next hearing', async () => {
    const closed = await seedCase({ title: 'Closed matter', status: 'closed' });
    await CaseModel.updateOne({ _id: closed.id }, { closedAt: new Date() });
    const open = await seedCase({ title: 'Open matter', clientUser: closed.clientUser });
    const team = await signIn(app, open.lawyer);
    for (const date of ['2099-02-01', '2099-01-02']) {
      await team
        .post(`/api/v1/cases/${open.id}/hearings`)
        .send({ date, purpose: 'Arguments' })
        .expect(201);
    }
    const agent = await signIn(app, open.clientUser);

    const response = await agent.get('/api/v1/portal/cases').expect(200);

    const { items } = paginatedSchema(portalCaseSummarySchema).parse(data(response));
    expect(items.map((item) => [item.title, item.nextHearing?.date ?? null])).toEqual([
      ['Open matter', '2099-01-02'],
      ['Closed matter', null],
    ]);
  });

  it('shows one case with its visible events and current shared documents', async () => {
    const mine = await seedCase();
    const team = await signIn(app, mine.lawyer);
    const base = `/api/v1/cases/${mine.id}`;
    await upload(team, `${base}/documents`, { visibility: 'client', name: 'old.pdf' }).expect(201);
    const first = await CaseDocumentModel.findOne().lean();
    await upload(team, `/api/v1/documents/${String(first?._id)}/versions`, {
      file: PNG,
      name: 'new.png',
    }).expect(201);
    await upload(team, `${base}/documents`, { name: 'private.pdf' }).expect(201);
    const agent = await signIn(app, mine.clientUser);

    const response = await agent.get(`/api/v1/portal/cases/${mine.id}`).expect(200);

    const detail = portalCaseDetailSchema.parse(data(response));
    expect(detail.documents.map((d) => [d.fileName, d.version])).toEqual([['new.png', 2]]);
    expect(detail.events.map((event) => event.type)).toEqual(['document_shared']);
    const entry = await AuditLogModel.findOne({ action: 'case.view' }).lean();
    expect(entry).toMatchObject({ meta: { via: 'portal' } });
  });

  it('shows the hearings still to come, soonest first, without reasons', async () => {
    const mine = await seedCase();
    const team = await signIn(app, mine.lawyer);
    for (const [date, purpose] of [
      ['2099-03-01', 'later'],
      ['2099-01-01', 'sooner'],
    ]) {
      await team.post(`/api/v1/cases/${mine.id}/hearings`).send({ date, purpose }).expect(201);
    }
    const agent = await signIn(app, mine.clientUser);

    const response = await agent.get(`/api/v1/portal/cases/${mine.id}`).expect(200);

    const detail = portalCaseDetailSchema.parse(data(response));
    expect(detail.hearings.map((h) => h.purpose)).toEqual(['sooner', 'later']);
    expect(Object.keys(detail.hearings[0] ?? {}).sort()).toEqual([
      'court',
      'date',
      'id',
      'purpose',
      'time',
    ]);
  });

  it('refuses another client’s case, hides deactivated ones and is for clients only', async () => {
    const mine = await seedCase();
    const theirs = await seedCase();
    const agent = await signIn(app, mine.clientUser);
    const staff = (await signInAs(app, 'staff')).agent;

    await agent.get(`/api/v1/portal/cases/${theirs.id}`).expect(403);
    await staff.get('/api/v1/portal/cases').expect(403);
    await CaseModel.updateOne({ _id: mine.record._id }, { isActive: false });
    await agent.get(`/api/v1/portal/cases/${mine.id}`).expect(404);
    const list = await agent.get('/api/v1/portal/cases').expect(200);
    expect(paginatedSchema(portalCaseSchema).parse(data(list)).total).toBe(0);
  });

  it('is empty for a client without a case', async () => {
    const { agent } = await signInAs(app, 'client');

    const response = await agent.get('/api/v1/portal/cases').expect(200);

    expect(paginatedSchema(portalCaseSchema).parse(data(response)).total).toBe(0);
  });
});
