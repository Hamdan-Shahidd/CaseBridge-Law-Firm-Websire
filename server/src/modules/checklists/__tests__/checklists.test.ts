import {
  documentRequestResponseSchema,
  documentRequestSchema,
  paginatedSchema,
  portalDocumentRequestResponseSchema,
  portalDocumentRequestSchema,
  type DocumentRequest,
} from '@casebridge/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { data, errorCode } from '../../../test/booking.js';
import { EXE, PDF, PNG, seedCase, upload } from '../../../test/cases.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestContext, createUser, signIn, type TestAgent } from '../../../test/helpers.js';
import { NOW } from '../../../test/hearings.js';
import { AuditLogModel } from '../../audit/model.js';
import { CaseModel } from '../../cases/model.js';
import { ClientModel } from '../../clients/model.js';
import { CaseDocumentModel } from '../../documents/model.js';
import { NotificationModel } from '../../notify/model.js';
import { DocumentRequestModel } from '../model.js';

useTestDatabase();

const { app, mailer, notifier } = createTestContext({
  env: { LOGIN_RATE_LIMIT_MAX: '1000', RATE_LIMIT_MAX: '5000' },
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  mailer.sent.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

const sent = async () => {
  await notifier.idle();
  return mailer.sent;
};

const LABELS = ['CNIC copy', 'Property papers', 'Rent agreement'];

/** A case with a three-item checklist, and both sides signed in. */
async function setUp() {
  const seeded = await seedCase();
  const team = await signIn(app, seeded.lawyer);
  const portal = await signIn(app, seeded.clientUser);
  const response = await team
    .post(`/api/v1/cases/${seeded.id}/document-requests`)
    .send({
      clientId: seeded.client.id,
      items: LABELS.map((label) => ({ label })),
      dueDate: '2026-12-05',
    })
    .expect(201);
  const { request } = documentRequestResponseSchema.parse(data(response));
  return { ...seeded, team, portal, request };
}

type Fixture = Awaited<ReturnType<typeof setUp>>;

const itemId = (request: DocumentRequest, index: number) => request.items[index]?.id as string;

function send(f: Fixture, index: number, file = PDF, name = 'scan.pdf', agent = f.portal) {
  const path = `/api/v1/portal/document-requests/${f.request.id}/items/${itemId(f.request, index)}/file`;
  return agent.post(path).attach('file', file, name);
}

const review = (f: Fixture, index: number, body: object, agent: TestAgent = f.team) =>
  agent
    .patch(`/api/v1/document-requests/${f.request.id}/items/${itemId(f.request, index)}`)
    .send(body);

async function teamView(f: Fixture) {
  const response = await f.team.get(`/api/v1/cases/${f.id}/document-requests`).expect(200);
  return paginatedSchema(documentRequestSchema).parse(data(response)).items;
}

async function clientView(f: Fixture, agent = f.portal) {
  const response = await agent.get(`/api/v1/portal/cases/${f.id}/checklist`).expect(200);
  return paginatedSchema(portalDocumentRequestSchema).parse(data(response)).items;
}

const fileId = async (f: Fixture, index: number) =>
  (await teamView(f))[0]?.items[index]?.file?.documentId as string;

describe('asking for documents', () => {
  it('lists them for both sides and emails the client once', async () => {
    const f = await setUp();
    const emails = await sent();

    expect(f.request.items.map((item) => [item.label, item.status])).toEqual(
      LABELS.map((label) => [label, 'requested']),
    );
    expect((await clientView(f))[0]).toMatchObject({ dueDate: '2026-12-05' });
    expect(emails.map((mail) => mail.to)).toEqual([f.clientUser.email]);
    expect(emails[0]?.text).toContain('- CNIC copy\n- Property papers\n- Rent agreement');
    expect(emails[0]?.text).toContain('Saturday 5 December 2026');
    expect(emails[0]?.text).toContain(`/portal/cases/${f.id}/documents`);
    expect(await AuditLogModel.countDocuments({ action: 'documentRequest.create' })).toBe(1);
  });

  it.each([
    ['no items', { items: [] }],
    ['a blank item', { items: [{ label: ' ' }] }],
    ['21 items', { items: Array.from({ length: 21 }, () => ({ label: 'Paper' })) }],
    ['a date that is not one', { dueDate: 'soon' }],
  ])('refuses %s', async (_name, change) => {
    const f = await setUp();

    await f.team
      .post(`/api/v1/cases/${f.id}/document-requests`)
      .send({ clientId: f.client.id, items: [{ label: 'Paper' }], ...change })
      .expect(400);
  });

  it('refuses a past due date, another case’s client and a closed case', async () => {
    const f = await setUp();
    const other = await seedCase();
    const ask = (body: object) =>
      f.team
        .post(`/api/v1/cases/${f.id}/document-requests`)
        .send({ clientId: f.client.id, items: [{ label: 'Paper' }], ...body });
    const own = { clientId: f.client.id };

    expect(errorCode(await ask({ ...own, dueDate: '2026-11-27' }).expect(400))).toBe(
      'DUE_DATE_PAST',
    );
    expect(errorCode(await ask({ clientId: other.client.id }).expect(400))).toBe(
      'CHECKLIST_NO_CLIENT',
    );
    await CaseModel.updateOne({ _id: f.id }, { status: 'closed' });
    expect(errorCode(await ask(own).expect(409))).toBe('CASE_CLOSED');
  });
});

describe('sending and reviewing', () => {
  it('takes a three-item checklist from asked to accepted, seen on both sides', async () => {
    const f = await setUp();

    for (const index of [0, 1, 2]) await send(f, index, PNG, `photo ${index}.png`).expect(201);
    const waiting = await teamView(f);

    expect(waiting[0]?.items.map((item) => item.status)).toEqual(Array(3).fill('submitted'));
    expect(waiting[0]?.items[0]?.file).toMatchObject({ fileName: 'photo 0.png', version: 1 });

    for (const index of [0, 1, 2]) {
      const documentId = await fileId(f, index);
      await review(f, index, { action: 'accept', documentId }).expect(200);
    }
    const done = await clientView(f);

    expect(done[0]?.items.map((item) => item.status)).toEqual(Array(3).fill('accepted'));
    const detail = await f.portal.get(`/api/v1/portal/cases/${f.id}`).expect(200);
    expect(data<{ checklist: object }>(detail).checklist).toEqual({
      total: 3,
      needed: 0,
      inReview: 0,
      accepted: 3,
    });
  });

  it('keeps the file with the case, for the firm only', async () => {
    const f = await setUp();

    await send(f, 0).expect(201);
    const document = await CaseDocumentModel.findOne().lean();

    expect(document).toMatchObject({
      folder: 'client_documents',
      visibility: 'internal',
      fileName: 'scan.pdf',
      uploadedBy: f.clientUser._id,
    });
    const link = `/api/v1/documents/${String(document?._id)}/download-link`;
    await f.team.post(link).expect(200);
    await f.portal.post(link).expect(403);
    const entry = await AuditLogModel.findOne({ action: 'document.create' }).lean();
    expect(entry?.meta).toMatchObject({ caseId: f.id, via: 'portal' });
  });

  it('refuses a file of the wrong type and stores nothing', async () => {
    const f = await setUp();

    const response = await send(f, 0, EXE, 'program.pdf').expect(400);

    expect(errorCode(response)).toBe('FILE_TYPE_NOT_ALLOWED');
    expect(await CaseDocumentModel.countDocuments()).toBe(0);
    expect((await clientView(f))[0]?.items[0]?.status).toBe('requested');
  });

  it('sends an item back with a reason, emails it and takes the new file as a version', async () => {
    const f = await setUp();
    await send(f, 0).expect(201);
    const first = await fileId(f, 0);
    await sent();
    mailer.sent.length = 0;
    const reason = 'The second page is cut off.';

    await review(f, 0, { action: 'reject', documentId: first, reason }).expect(200);
    const emails = await sent();

    expect((await clientView(f))[0]?.items[0]).toMatchObject({
      status: 'rejected',
      rejectReason: reason,
    });
    expect(emails.map((mail) => mail.to)).toEqual([f.clientUser.email]);
    expect(emails[0]?.text).toContain('Document: CNIC copy');
    expect(emails[0]?.text).toContain(`Reason: ${reason}`);

    const again = await send(f, 0, PDF, 'both pages.pdf').expect(201);

    const { request } = portalDocumentRequestResponseSchema.parse(data(again));
    expect(request.items[0]).toMatchObject({
      status: 'submitted',
      rejectReason: null,
      file: { fileName: 'both pages.pdf' },
    });
    expect((await teamView(f))[0]?.items[0]?.file?.version).toBe(2);
    expect(await CaseDocumentModel.countDocuments({ isCurrent: true })).toBe(1);
  });

  it('never judges a file the reviewer has not seen', async () => {
    const f = await setUp();
    await send(f, 0).expect(201);
    const seen = await fileId(f, 0);
    await send(f, 0, PNG, 'newer.png').expect(201);

    const response = await review(f, 0, { action: 'accept', documentId: seen }).expect(409);

    expect(errorCode(response)).toBe('CHECKLIST_CHANGED');
    expect((await teamView(f))[0]?.items[0]?.status).toBe('submitted');
  });

  it('lets only one of two reviews made at once succeed', async () => {
    const f = await setUp();
    await send(f, 0).expect(201);
    const documentId = await fileId(f, 0);

    const results = await Promise.all([
      review(f, 0, { action: 'accept', documentId }),
      review(f, 0, { action: 'reject', documentId, reason: 'Blurred.' }),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('keeps one file when the same item is sent twice at once', async () => {
    const f = await setUp();

    const results = await Promise.all([send(f, 0), send(f, 0)]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await CaseDocumentModel.countDocuments()).toBe(1);
  });

  it('cannot accept what is not there, or replace what is accepted', async () => {
    const f = await setUp();
    await review(f, 0, { action: 'accept', documentId: '000000000000000000000001' }).expect(409);

    await send(f, 0).expect(201);
    const documentId = await fileId(f, 0);
    await f.team.post(`/api/v1/documents/${documentId}/deactivate`).expect(200);
    const gone = await review(f, 0, { action: 'accept', documentId }).expect(409);
    expect(errorCode(gone)).toBe('CHECKLIST_FILE_MISSING');
    const back = { action: 'reject', documentId: null, reason: 'Send it again.' };
    await review(f, 0, back).expect(200);

    await send(f, 0).expect(201);
    await review(f, 0, { action: 'accept', documentId: await fileId(f, 0) }).expect(200);
    expect(errorCode(await send(f, 0).expect(409))).toBe('ITEM_ALREADY_ACCEPTED');
  });

  it('hides withdrawn items, and a request with none left, but keeps the record', async () => {
    const f = await setUp();

    await review(f, 0, { action: 'withdraw' }).expect(200);
    expect((await clientView(f))[0]?.items.map((item) => item.label)).toEqual(LABELS.slice(1));
    await send(f, 0).expect(404);
    await review(f, 1, { action: 'withdraw' }).expect(200);
    const last = await review(f, 2, { action: 'withdraw' }).expect(200);

    expect(data(last)).toEqual({ request: null });
    expect(await clientView(f)).toEqual([]);
    expect(await teamView(f)).toEqual([]);
    expect(await DocumentRequestModel.countDocuments()).toBe(1);
  });

  it('keeps one client’s request from another client on the same case', async () => {
    const f = await setUp();
    const otherUser = await createUser({ role: 'client' });
    const other = await ClientModel.create({
      userId: otherUser._id,
      name: otherUser.name,
      email: otherUser.email,
    });
    await CaseModel.updateOne({ _id: f.id }, { $push: { clientIds: other._id } });
    const agent = await signIn(app, otherUser);

    expect(await clientView(f, agent)).toEqual([]);
    await send(f, 0, PDF, 'mine.pdf', agent).expect(403);
  });

  it('sends no email for an accepted item', async () => {
    const f = await setUp();
    await send(f, 0).expect(201);
    const before = await NotificationModel.countDocuments();

    await review(f, 0, { action: 'accept', documentId: await fileId(f, 0) }).expect(200);

    expect(await NotificationModel.countDocuments()).toBe(before);
  });

  it('records views and reviews, with no file names or reasons', async () => {
    const f = await setUp();
    await send(f, 0).expect(201);
    const documentId = await fileId(f, 0);
    await review(f, 0, { action: 'reject', documentId, reason: 'SECRET-REASON' }).expect(200);
    await clientView(f);
    await upload(f.team, `/api/v1/cases/${f.id}/documents`).expect(201);

    const entries = await AuditLogModel.find().lean();
    const actions = entries.map((entry) => entry.action);

    expect(actions).toEqual(
      expect.arrayContaining([
        'case.checklist.view',
        'documentRequest.submit',
        'documentRequest.reject',
      ]),
    );
    expect(JSON.stringify(entries)).not.toMatch(/SECRET-REASON|scan\.pdf|CNIC/);
  });
});
