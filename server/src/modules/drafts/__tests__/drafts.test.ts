/** Drafting (G3): who may make, edit, approve and share a draft. */
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createFakeAi, DRAFT_ANSWER, unavailable } from '../../../test/ai.js';
import { data, errorCode } from '../../../test/booking.js';
import { seedCase } from '../../../test/cases.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestContext, createUser, signIn, signInAs } from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/model.js';
import { CaseDocumentModel } from '../../documents/model.js';
import { DraftModel } from '../model.js';

useTestDatabase();

const ai = createFakeAi();
const { app } = createTestContext({ ai, env: { LOGIN_RATE_LIMIT_MAX: '1000' } });

beforeEach(() => {
  ai.drafts.length = 0;
  ai.draftWith(() => DRAFT_ANSWER);
});

interface Draft {
  id: string;
  status: string;
  shared: boolean;
  title: string;
  approvedByName: string | null;
  content: { type: string; content: { type: string; attrs?: { level?: number } }[] };
}

async function setUp() {
  const lawyer = await createUser({ role: 'lawyer', name: 'Sara Ahmed' });
  const seeded = await seedCase({ lawyer, clientName: 'Ali Khan' });
  const agent = await signIn(app, lawyer);
  return { ...seeded, agent };
}

async function makeDraft(set: Awaited<ReturnType<typeof setUp>>): Promise<Draft> {
  const response = await set.agent
    .post(`/api/v1/cases/${set.id}/drafts`)
    .send({ template: 'legal_notice', facts: 'The deposit was not returned.' })
    .expect(201);
  return data<{ draft: Draft }>(response).draft;
}

const edited = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Edited by the lawyer.' }] }],
};

describe('making a draft', () => {
  it('sends the case facts and saves the answer as needing review', async () => {
    const set = await setUp();
    const draft = await makeDraft(set);

    expect(ai.drafts[0]).toMatchObject({
      template: 'legal_notice',
      context: {
        caseNumber: set.record.caseNumber,
        clientName: 'Ali Khan',
        lawyerName: 'Sara Ahmed',
        summary: 'The deposit was not returned.',
      },
    });
    expect(draft.status).toBe('needs_review');
    expect(draft.title).toBe(`Legal notice - ${set.record.caseNumber}`);
    expect(draft.content.content[0]).toMatchObject({ type: 'heading', attrs: { level: 1 } });
    expect(await AuditLogModel.countDocuments({ action: 'draft.create' })).toBe(1);
  });

  it('says so when the AI service is down, and saves nothing', async () => {
    const set = await setUp();
    ai.draftWith(() => unavailable());
    const response = await set.agent
      .post(`/api/v1/cases/${set.id}/drafts`)
      .send({ template: 'affidavit' })
      .expect(503);
    expect(errorCode(response)).toBe('DRAFT_UNAVAILABLE');
    expect(await DraftModel.countDocuments()).toBe(0);
  });

  it('refuses an unknown template', async () => {
    const set = await setUp();
    await set.agent.post(`/api/v1/cases/${set.id}/drafts`).send({ template: 'will' }).expect(400);
  });
});

describe('who may reach a draft', () => {
  it('is only a lawyer on the case', async () => {
    const set = await setUp();
    const draft = await makeDraft(set);
    const { agent: stranger } = await signInAs(app, 'lawyer');
    const calls = [
      stranger.get(`/api/v1/cases/${set.id}/drafts`),
      stranger.post(`/api/v1/cases/${set.id}/drafts`).send({ template: 'affidavit' }),
      stranger.get(`/api/v1/drafts/${draft.id}`),
      stranger.patch(`/api/v1/drafts/${draft.id}`).send({ title: 'Mine now' }),
      stranger.post(`/api/v1/drafts/${draft.id}/approve`),
      stranger.get(`/api/v1/drafts/${draft.id}/docx`),
      stranger.post(`/api/v1/drafts/${draft.id}/share`),
    ];
    for (const call of calls) expect((await call).status).toBe(403);
    expect((await DraftModel.findById(draft.id).lean())?.status).toBe('needs_review');
  });

  it.each(['admin', 'staff', 'client'] as const)('is not a %s', async (role) => {
    const set = await setUp();
    const draft = await makeDraft(set);
    const { agent } = await signInAs(app, role);
    await agent.get(`/api/v1/drafts/${draft.id}`).expect(403);
    await agent.post(`/api/v1/drafts/${draft.id}/approve`).expect(403);
  });

  it('records each view', async () => {
    const set = await setUp();
    const draft = await makeDraft(set);
    await set.agent.get(`/api/v1/drafts/${draft.id}`).expect(200);
    const list = data<{ items: object[] }>(await set.agent.get(`/api/v1/cases/${set.id}/drafts`));
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).not.toHaveProperty('content');
    expect(await AuditLogModel.countDocuments({ action: 'draft.view' })).toBe(1);
  });
});

describe('editing, approving and sharing', () => {
  it('cannot be shared before a lawyer approves it', async () => {
    const set = await setUp();
    const draft = await makeDraft(set);
    const response = await set.agent.post(`/api/v1/drafts/${draft.id}/share`).expect(409);
    expect(errorCode(response)).toBe('DRAFT_NOT_APPROVED');
    expect(await CaseDocumentModel.countDocuments()).toBe(0);
  });

  it('loses its approval on any edit', async () => {
    const set = await setUp();
    const draft = await makeDraft(set);
    const approved = data<{ draft: Draft }>(
      await set.agent.post(`/api/v1/drafts/${draft.id}/approve`).expect(200),
    ).draft;
    expect(approved).toMatchObject({ status: 'approved', approvedByName: 'Sara Ahmed' });

    const after = data<{ draft: Draft }>(
      await set.agent.patch(`/api/v1/drafts/${draft.id}`).send({ content: edited }).expect(200),
    ).draft;
    expect(after).toMatchObject({ status: 'needs_review', approvedByName: null });
    await set.agent.post(`/api/v1/drafts/${draft.id}/share`).expect(409);
  });

  it('refuses content the editor cannot make', async () => {
    const set = await setUp();
    const draft = await makeDraft(set);
    const patch = (content: unknown) =>
      set.agent.patch(`/api/v1/drafts/${draft.id}`).send({ content });
    await patch({ type: 'doc', content: [{ type: 'script' }] }).expect(400);
    await patch({ type: 'doc', content: [{ type: 'paragraph', attrs: { onclick: 'x' } }] }).expect(
      400,
    );
    let deep: object = { type: 'paragraph' };
    for (let level = 0; level < 12; level += 1) deep = { type: 'blockquote', content: [deep] };
    await patch({ type: 'doc', content: [deep] }).expect(400);
  });

  it('becomes a document the client can see once approved, then a new version', async () => {
    const set = await setUp();
    const draft = await makeDraft(set);
    await set.agent.post(`/api/v1/drafts/${draft.id}/approve`).expect(200);
    const shared = data<{ draft: Draft }>(
      await set.agent.post(`/api/v1/drafts/${draft.id}/share`).expect(200),
    ).draft;
    expect(shared.shared).toBe(true);

    const first = await CaseDocumentModel.findOne().lean();
    expect(first).toMatchObject({ visibility: 'client', version: 1, folder: 'pleadings' });
    expect(first?.fileName).toMatch(/\.docx$/);

    await set.agent.post(`/api/v1/drafts/${draft.id}/share`).expect(200);
    expect(await CaseDocumentModel.countDocuments({ groupId: first!.groupId })).toBe(2);
  });

  it('downloads as a Word file', async () => {
    const set = await setUp();
    const draft = await makeDraft(set);
    const response = await set.agent
      .get(`/api/v1/drafts/${draft.id}/docx`)
      .buffer(true)
      .parse((res, done) => {
        const parts: Buffer[] = [];
        res.on('data', (part: Buffer) => parts.push(part));
        res.on('end', () => done(null, Buffer.concat(parts)));
      })
      .expect(200);
    expect(response.headers['content-type']).toContain('wordprocessingml');
    expect((response.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    expect(await AuditLogModel.countDocuments({ action: 'draft.download' })).toBe(1);
  });

  it('is never reachable without signing in', async () => {
    const set = await setUp();
    const draft = await makeDraft(set);
    await request(app).get(`/api/v1/drafts/${draft.id}`).expect(401);
  });
});
