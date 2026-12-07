/**
 * Every route that reaches a case record, called by people who may and may not reach it. The list
 * comes from the route table, so a new route without an entry below fails here.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createFakeAi } from '../../../test/ai.js';
import { PDF, seedCase, upload } from '../../../test/cases.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestContext, signIn, signInAs, type TestAgent } from '../../../test/helpers.js';
import type { RouteDefinition } from '../../../http/routes.js';
import { karachiDate, toUtc } from '../../../lib/time.js';
import { DocumentRequestModel } from '../../checklists/model.js';
import { InvoiceModel, TimeEntryModel } from '../../billing/model.js';
import { CaseDocumentModel } from '../../documents/model.js';
import { HearingModel } from '../../hearings/model.js';
import { DraftModel } from '../../drafts/model.js';
import { MessageModel } from '../../messages/model.js';
import { TaskModel } from '../../tasks/model.js';
import { CaseEventModel } from '../events.model.js';
import { CaseNoteModel } from '../notes.model.js';

useTestDatabase();

const { app, routes } = createTestContext({
  ai: createFakeAi(),
  env: { LOGIN_RATE_LIMIT_MAX: '1000', RATE_LIMIT_MAX: '5000' },
});

const RECORD_PATH =
  /^\/api\/v1\/(?:portal\/)?(cases|documents|case-events|case-notes|hearings|document-requests|messages|tasks|drafts|invoices|time-entries)\/:id/;
const recordRoutes = routes.filter((route) => RECORD_PATH.test(route.path));
const label = (route: RouteDefinition) => `${route.method.toUpperCase()} ${route.path}`;

/** What a valid request to each route carries. */
const BODIES: Record<string, Record<string, unknown> | 'file'> = {
  'GET /api/v1/cases/:id': {},
  'PATCH /api/v1/cases/:id': { judge: 'Justice Example' },
  'PUT /api/v1/cases/:id/lawyers': { lawyerIds: ['000000000000000000000001'] },
  'POST /api/v1/cases/:id/deactivate': {},
  'POST /api/v1/cases/:id/reactivate': {},
  'GET /api/v1/cases/:id/timeline': {},
  'POST /api/v1/cases/:id/events': { type: 'filed', title: 'Filed', date: '2026-11-20' },
  'POST /api/v1/case-events/:id/hide': {},
  'GET /api/v1/cases/:id/notes': {},
  'POST /api/v1/cases/:id/notes': { body: 'A note.' },
  'POST /api/v1/case-notes/:id/hide': {},
  'GET /api/v1/cases/:id/documents': {},
  'POST /api/v1/cases/:id/documents': 'file',
  'GET /api/v1/documents/:id/versions': {},
  'POST /api/v1/documents/:id/versions': 'file',
  'PATCH /api/v1/documents/:id': { visibility: 'client' },
  'POST /api/v1/documents/:id/deactivate': {},
  'POST /api/v1/documents/:id/download-link': {},
  'GET /api/v1/cases/:id/hearings': {},
  'POST /api/v1/cases/:id/hearings': { date: '2099-01-02', purpose: 'Arguments' },
  'PATCH /api/v1/hearings/:id': { purpose: 'Evidence' },
  'POST /api/v1/hearings/:id/reschedule': { date: '2099-02-01', reason: 'Leave', sequence: 0 },
  'POST /api/v1/hearings/:id/cancel': { reason: 'Withdrawn', sequence: 0 },
  'POST /api/v1/hearings/:id/outcome': { outcome: 'Adjourned', sequence: 0 },
  'GET /api/v1/cases/:id/document-requests': {},
  'POST /api/v1/cases/:id/document-requests': { clientId: 'CLIENT', items: [{ label: 'CNIC' }] },
  'PATCH /api/v1/document-requests/:id/items/:itemId': { action: 'withdraw' },
  'GET /api/v1/portal/cases/:id': {},
  'GET /api/v1/portal/cases/:id/checklist': {},
  'POST /api/v1/portal/document-requests/:id/items/:itemId/file': 'file',
  'GET /api/v1/cases/:id/assignees': {},
  'POST /api/v1/cases/:id/tasks': { title: 'Task', assigneeId: 'LAWYER', dueDate: '2099-01-01' },
  'PATCH /api/v1/tasks/:id': { status: 'done' },
  'GET /api/v1/cases/:id/messages': {},
  'POST /api/v1/cases/:id/messages': { body: 'A message.' },
  'POST /api/v1/cases/:id/messages/read': {},
  'POST /api/v1/messages/:id/attachments/:attachmentId/download-link': {},
  'GET /api/v1/cases/:id/drafts': {},
  'POST /api/v1/cases/:id/drafts': { template: 'affidavit' },
  'GET /api/v1/drafts/:id': {},
  'PATCH /api/v1/drafts/:id': { title: 'New title' },
  'POST /api/v1/drafts/:id/approve': {},
  'GET /api/v1/drafts/:id/docx': {},
  'POST /api/v1/drafts/:id/share': {},
  'GET /api/v1/cases/:id/time-entries': {},
  'POST /api/v1/cases/:id/time-entries': { date: '2026-01-05', minutes: 30, description: 'Work' },
  'PATCH /api/v1/time-entries/:id': { minutes: 45 },
  'POST /api/v1/time-entries/:id/deactivate': {},
  'GET /api/v1/cases/:id/fee-agreement': {},
  'PUT /api/v1/cases/:id/fee-agreement': { kind: 'fixed', amount: 500_000 },
  'GET /api/v1/cases/:id/invoices': {},
  'POST /api/v1/cases/:id/invoices': {
    clientId: 'CLIENT',
    lines: [{ description: 'Fee', amount: 100_000 }],
    dueDate: '2099-01-01',
  },
  'GET /api/v1/invoices/:id': {},
  'POST /api/v1/invoices/:id/issue': {},
  'POST /api/v1/invoices/:id/void': {},
  'GET /api/v1/invoices/:id/pdf': {},
  'POST /api/v1/invoices/:id/payments': { method: 'cash' },
  'GET /api/v1/portal/cases/:id/invoices': {},
  'GET /api/v1/portal/invoices/:id/pdf': {},
  'POST /api/v1/portal/invoices/:id/checkout': {},
};

let fixture: Awaited<ReturnType<typeof setUp>>;

async function setUp() {
  const seeded = await seedCase();
  const assigned = await signIn(app, seeded.lawyer);
  await upload(assigned, `/api/v1/cases/${seeded.id}/documents`).expect(201);
  const document = await CaseDocumentModel.findOne().lean();
  const event = await CaseEventModel.create({
    caseId: seeded.record._id,
    type: 'filed',
    title: 'Filed',
    date: new Date(),
    createdBy: seeded.lawyer._id,
  });
  const note = await CaseNoteModel.create({
    caseId: seeded.record._id,
    body: 'Internal.',
    authorId: seeded.lawyer._id,
  });
  // A hearing of today, so that every change to it is allowed.
  const today = karachiDate(new Date());
  const hearing = await HearingModel.create({
    caseId: seeded.record._id,
    date: today,
    time: null,
    startsAt: toUtc(today, '00:00'),
    purpose: 'Arguments',
    createdBy: seeded.lawyer._id,
  });
  const request = await DocumentRequestModel.create({
    caseId: seeded.record._id,
    clientId: seeded.client._id,
    items: [{ label: 'CNIC copy' }],
    createdBy: seeded.lawyer._id,
  });
  const message = await MessageModel.create({
    caseId: seeded.record._id,
    senderId: seeded.lawyer._id,
    senderRole: 'lawyer',
    attachments: [
      { fileName: 'a.pdf', mimeType: 'application/pdf', size: 1, sha256: 'x', storageKey: 'a' },
    ],
  });
  const task = await TaskModel.create({
    caseId: seeded.record._id,
    title: 'Task',
    assigneeId: seeded.lawyer._id,
    dueDate: today,
    rank: 1,
    createdBy: seeded.lawyer._id,
  });
  // Approved, so that every route on it, sharing included, is allowed.
  const draft = await DraftModel.create({
    caseId: seeded.record._id,
    template: 'affidavit',
    title: 'Affidavit',
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
    status: 'approved',
    aiText: 'none',
    createdBy: seeded.lawyer._id,
  });
  const invoice = {
    caseId: seeded.record._id,
    clientId: seeded.client._id,
    lines: [{ description: 'Fee', amount: 100_000 }],
    total: 100_000,
    dueDate: '2099-01-01',
    createdBy: seeded.lawyer._id,
  };
  const issued = await InvoiceModel.create({ ...invoice, status: 'issued', number: 'INV-T-1' });
  const unissued = await InvoiceModel.create(invoice);
  const entry = await TimeEntryModel.create({
    caseId: seeded.record._id,
    userId: seeded.lawyer._id,
    date: '2026-01-05',
    minutes: 30,
    description: 'Work',
  });
  const ids: Record<string, string> = {
    invoices: issued.id,
    draftInvoice: unissued.id,
    'time-entries': entry.id,
    drafts: draft.id,
    tasks: task.id,
    'document-requests': request.id,
    messages: message.id,
    itemId: String(request.items[0]?._id),
    attachmentId: String(message.attachments[0]?._id),
    hearings: hearing.id,
    cases: seeded.id,
    documents: String(document?._id),
    'case-events': event.id,
    'case-notes': note.id,
  };
  return { ...seeded, assigned, ids };
}

beforeEach(async () => {
  fixture = await setUp();
});

function call(agent: TestAgent, route: RouteDefinition) {
  const kind = RECORD_PATH.exec(route.path)?.[1] as string;
  // Only a draft can be issued; everything else is tried on an issued invoice.
  const target = label(route).endsWith('/issue') ? 'draftInvoice' : kind;
  const path = route.path
    .replace(':id', fixture.ids[target] as string)
    .replace(':itemId', fixture.ids.itemId as string)
    .replace(':attachmentId', fixture.ids.attachmentId as string);
  const body = BODIES[label(route)];
  if (body === 'file') {
    return upload(agent, path, { file: PDF, name: 'next.pdf' });
  }
  if (body && 'assigneeId' in body) {
    return agent[route.method](path).send({ ...body, assigneeId: fixture.lawyer.id });
  }
  if (body && 'clientId' in body) {
    return agent[route.method](path).send({ ...body, clientId: fixture.client.id });
  }
  return agent[route.method](path).send(body);
}

it('has a sample request for every record route', () => {
  expect(recordRoutes.map(label).sort()).toEqual(Object.keys(BODIES).sort());
});

describe.each(recordRoutes.map((route) => [label(route), route] as const))('%s', (_name, route) => {
  const permission = 'permission' in route.access ? route.access.permission : '';
  const lawyerMay = ![
    'payments.record',
    'payments.checkout',
    'cases.assign',
    'cases.deactivate',
    // The client's own side of the portal: nobody at the firm uses it.
    'portal.read',
    'documentRequests.upload',
  ].includes(permission);
  // Paying also needs online payment switched on, which these cases are not about.
  const clientsOwn = ['portal.read', 'documentRequests.upload', 'payments.checkout'].includes(
    permission,
  );
  // Drafting is legal work product: not even an Admin who is not a Lawyer.
  const adminMay = !clientsOwn && !permission.startsWith('ai.drafts');

  it('refuses a Lawyer who is not on the case', async () => {
    const { agent } = await signInAs(app, 'lawyer');

    await call(agent, route).expect(403);
  });

  it('refuses a client who is not on the case', async () => {
    const { agent } = await signInAs(app, 'client');

    await call(agent, route).expect(403);
  });

  it(`${lawyerMay ? 'serves' : 'refuses'} the assigned Lawyer`, async () => {
    const response = await call(fixture.assigned, route);

    if (lawyerMay) expect([200, 201]).toContain(response.status);
    else expect(response.status).toBe(403);
  });

  it(`${adminMay ? 'serves' : 'refuses'} an Admin`, async () => {
    const { agent } = await signInAs(app, 'admin');

    const response = await call(agent, route);

    // Assigning an unknown lawyer is invalid, which still shows access was granted.
    expect(adminMay ? [200, 201, 400] : [403]).toContain(response.status);
  });

  const clientMay = ['portal.read', 'documentRequests.upload', 'messages.read', 'messages.send'];
  if (clientMay.includes(permission) || permission === 'documents.download') {
    it("serves the case's own client", async () => {
      const agent = await signIn(app, fixture.clientUser);

      const response = await call(agent, route);

      // A document the firm has not shared stays closed, even to the case's client.
      expect(permission === 'documents.download' ? [403] : [200, 201]).toContain(response.status);
    });
  }
});
