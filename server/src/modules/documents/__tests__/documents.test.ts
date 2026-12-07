import {
  documentResponseSchema,
  documentSchema,
  downloadLinkSchema,
  MAX_FILE_BYTES,
  paginatedSchema,
  type CaseDocument,
} from '@casebridge/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { data, errorCode } from '../../../test/booking.js';
import { DOCX, download, EXE, JPG, PDF, PNG, seedCase, upload } from '../../../test/cases.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestApp, signIn, signInAs, type TestAgent } from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/model.js';
import { CaseEventModel } from '../../cases/events.model.js';
import { CaseDocumentModel } from '../model.js';

useTestDatabase();

const app = createTestApp({ env: { LOGIN_RATE_LIMIT_MAX: '100' } });

afterEach(() => {
  vi.useRealTimers();
});

async function setUp() {
  const seeded = await seedCase();
  const agent = await signIn(app, seeded.lawyer);
  const base = `/api/v1/cases/${seeded.id}/documents`;
  const add = async (options: Parameters<typeof upload>[2] = {}) =>
    documentResponseSchema.parse(data(await upload(agent, base, options).expect(201))).document;
  const version = async (id: string, options: Parameters<typeof upload>[2] = {}) =>
    documentResponseSchema.parse(
      data(await upload(agent, `/api/v1/documents/${id}/versions`, options).expect(201)),
    ).document;
  const current = async (who: TestAgent = agent) =>
    paginatedSchema(documentSchema).parse(data(await who.get(base).expect(200))).items;
  const link = (who: TestAgent, document: CaseDocument) =>
    who.post(`/api/v1/documents/${document.id}/download-link`);
  return { ...seeded, agent, base, add, version, current, link };
}

describe('uploading', () => {
  it.each([
    ['a PDF', PDF, 'a.pdf', 'application/pdf'],
    ['a PNG', PNG, 'a.png', 'image/png'],
    ['a JPEG', JPG, 'a.JPEG', 'image/jpeg'],
    [
      'a Word file',
      DOCX,
      'a.docx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
  ])('accepts %s', async (_label, file, name, mimeType) => {
    const { add } = await setUp();

    const document = await add({ file, name });

    expect(document).toMatchObject({ version: 1, mimeType, size: file.length, fileName: name });
  });

  it('keeps an Urdu file name and drops any folder path', async () => {
    const { add } = await setUp();

    expect((await add({ name: 'بیان.pdf' })).fileName).toBe('بیان.pdf');
    expect((await add({ name: '..\\..\\secret/plan.pdf' })).fileName).toBe('plan.pdf');
  });

  it('stores the facts but never sends the storage key', async () => {
    const { agent, base, record } = await setUp();

    const response = await upload(agent, base).expect(201);

    expect(JSON.stringify(response.body)).not.toMatch(/storageKey|sha256/);
    const stored = await CaseDocumentModel.findOne().lean();
    expect(stored?.storageKey).toMatch(new RegExp(`^cases/${record.id}/[\\w-]{43}$`));
    expect(stored?.sha256).toMatch(/^[a-f\d]{64}$/);
    const entry = await AuditLogModel.findOne({ action: 'document.create' }).lean();
    expect(entry?.meta).toEqual({ caseId: record.id });
  });

  it.each([
    ['a program renamed to .pdf', EXE, 'invoice.pdf'],
    ['plain text', Buffer.from('hello'), 'notes.pdf'],
    ['a PDF named as an image', PDF, 'photo.png'],
    ['a name with no ending', PDF, 'statement'],
    ['an empty file', Buffer.alloc(0), 'empty.pdf'],
  ])('refuses %s', async (_label, file, name) => {
    const { agent, base } = await setUp();

    const response = await upload(agent, base, { file, name }).expect(400);

    expect(errorCode(response)).toBe('FILE_TYPE_NOT_ALLOWED');
    expect(await CaseDocumentModel.countDocuments()).toBe(0);
  });

  it('refuses a file over 10 MB and accepts one of exactly 10 MB', async () => {
    const { agent, base } = await setUp();
    const big = Buffer.concat([PDF, Buffer.alloc(MAX_FILE_BYTES - PDF.length)]);

    await upload(agent, base, { file: big }).expect(201);
    const response = await upload(agent, base, {
      file: Buffer.concat([big, Buffer.alloc(1)]),
    }).expect(413);

    expect(errorCode(response)).toBe('FILE_TOO_LARGE');
  });

  it('needs one file, a folder and a known visibility', async () => {
    const { agent, base } = await setUp();

    await agent.post(base).field('folder', 'evidence').expect(400);
    await upload(agent, base, { folder: 'nowhere' }).expect(400);
    await upload(agent, base, { visibility: 'everyone' }).expect(400);
    await upload(agent, base).attach('file', PDF, 'second.pdf').expect(400);
    expect(await CaseDocumentModel.countDocuments()).toBe(0);
  });

  it('is internal unless shared, and sharing goes on the timeline', async () => {
    const { add, record } = await setUp();

    await add();
    expect(await CaseEventModel.countDocuments()).toBe(0);
    await add({ visibility: 'client', name: 'shared.pdf' });

    const event = await CaseEventModel.findOne({ caseId: record._id }).lean();
    expect(event).toMatchObject({
      type: 'document_shared',
      title: 'shared.pdf',
      visibleToClient: true,
    });
  });
});

describe('versions', () => {
  it('replaces the current version and keeps the older one', async () => {
    const { agent, add, version, current } = await setUp();
    const first = await add({ folder: 'orders', visibility: 'client' });

    const second = await version(first.id, { file: PNG, name: 'scan.png', folder: 'other' });

    expect(second).toMatchObject({
      version: 2,
      groupId: first.groupId,
      // The folder and visibility belong to the document, not to the upload.
      folder: 'orders',
      visibility: 'client',
    });
    expect((await current()).map((d) => d.id)).toEqual([second.id]);
    const response = await agent.get(`/api/v1/documents/${first.id}/versions`).expect(200);
    const all = paginatedSchema(documentSchema).parse(data(response)).items;
    expect(all.map((d) => d.version)).toEqual([2, 1]);
    expect(await AuditLogModel.countDocuments({ action: 'document.version' })).toBe(1);
  });

  it('leaves exactly one current version when several arrive at once', async () => {
    const { agent, add, current } = await setUp();
    const first = await add();

    const responses = await Promise.all(
      [1, 2, 3].map(() => upload(agent, `/api/v1/documents/${first.id}/versions`)),
    );

    expect(responses.map((r) => r.status)).toEqual([201, 201, 201]);
    const stored = await CaseDocumentModel.find().lean();
    expect(stored.map((d) => d.version).sort()).toEqual([1, 2, 3, 4]);
    expect(stored.filter((d) => d.isCurrent)).toHaveLength(1);
    expect((await current()).map((d) => d.version)).toEqual([4]);
  });

  it('shares or withdraws every version together', async () => {
    const { agent, add, version, record } = await setUp();
    const first = await add();
    await version(first.id);

    await agent.patch(`/api/v1/documents/${first.id}`).send({ visibility: 'client' }).expect(200);

    const stored = await CaseDocumentModel.find().lean();
    expect(stored.every((d) => d.visibility === 'client')).toBe(true);
    expect(await CaseEventModel.countDocuments({ caseId: record._id })).toBe(1);
    await agent.patch(`/api/v1/documents/${first.id}`).send({ visibility: 'internal' }).expect(200);
    const entry = await AuditLogModel.findOne({ action: 'document.visibility' }).sort({ at: -1 });
    expect(entry?.meta).toEqual({ visibility: 'internal' });
  });

  it('hides a deactivated document and keeps its files', async () => {
    const { agent, add, current, link } = await setUp();
    const first = await add();

    await agent.post(`/api/v1/documents/${first.id}/deactivate`).expect(200);

    expect(await current()).toEqual([]);
    await link(agent, first).expect(404);
    await agent.get(`/api/v1/documents/${first.id}/versions`).expect(404);
    expect(await CaseDocumentModel.countDocuments()).toBe(1);
  });
});

describe('downloading', () => {
  it('gives a short link that serves the file as a download, and records it', async () => {
    const { agent, add, link } = await setUp();
    const document = await add({ name: 'بیان.pdf' });

    const response = await link(agent, document).expect(200);
    const { url, expiresAt } = downloadLinkSchema.parse(data(response));
    const file = await download(app, url).expect(200);

    expect(Buffer.compare(file.body as Buffer, PDF)).toBe(0);
    expect(file.headers['content-type']).toContain('application/pdf');
    expect(file.headers['content-disposition']).toContain('attachment');
    expect(file.headers['content-disposition']).toContain(
      `filename*=UTF-8''${encodeURIComponent('بیان.pdf')}`,
    );
    expect(file.headers['x-content-type-options']).toBe('nosniff');
    expect(file.headers['cache-control']).toBe('no-store');
    expect(Date.parse(expiresAt) - Date.now()).toBeLessThanOrEqual(60_000);
    const entry = await AuditLogModel.findOne({ action: 'document.download' }).lean();
    expect(entry?.meta).toEqual({ version: 1, via: 'team' });
  });

  it('stops working after 60 seconds, or if anything in it is changed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { agent, add, link } = await setUp();
    const document = await add();
    const { url } = downloadLinkSchema.parse(data(await link(agent, document).expect(200)));
    const changed = url.replace(/.$/, (last) => (last === 'A' ? 'B' : 'A'));

    await download(app, changed).expect(403);
    await download(app, url.split('?')[0] as string).expect(403);
    vi.setSystemTime(Date.now() + 61_000);
    await download(app, url).expect(403);
  });

  it('lets a client download only the current version of a shared document', async () => {
    const { add, version, link, clientUser } = await setUp();
    const shared = await add({ visibility: 'client' });
    const newer = await version(shared.id);
    const internal = await add({ name: 'private.pdf' });
    const client = await signIn(app, clientUser);
    const outsider = (await signInAs(app, 'client')).agent;

    const response = await link(client, newer).expect(200);
    await download(app, downloadLinkSchema.parse(data(response)).url).expect(200);
    await link(client, shared).expect(403);
    await link(client, internal).expect(403);
    await link(outsider, newer).expect(403);

    const entries = await AuditLogModel.find({ action: 'document.download' }).lean();
    expect(entries.map((e): unknown => e.meta)).toEqual([{ version: 2, via: 'portal' }]);
  });
});
