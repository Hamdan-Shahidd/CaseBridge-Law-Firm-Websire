/** The spec's M10 check, and the filters of the activity log. */
import { auditEntrySchema, paginatedSchema } from '@casebridge/shared';
import { describe, expect, it } from 'vitest';
import { data } from '../../../test/booking.js';
import { seedCase, upload } from '../../../test/cases.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestContext, signIn, signInAs } from '../../../test/helpers.js';
import { karachiDate } from '../../../lib/time.js';
import { CaseDocumentModel } from '../../documents/model.js';

useTestDatabase();

const { app } = createTestContext({
  env: { LOGIN_RATE_LIMIT_MAX: '1000', RATE_LIMIT_MAX: '5000' },
});

async function setUp() {
  const seeded = await seedCase();
  const lawyer = await signIn(app, seeded.lawyer);
  const client = await signIn(app, seeded.clientUser);
  await upload(lawyer, `/api/v1/cases/${seeded.id}/documents`, {
    visibility: 'client',
    name: 'interim order.pdf',
  }).expect(201);
  const document = await CaseDocumentModel.findOne().lean();
  await client.post(`/api/v1/documents/${String(document?._id)}/download-link`).expect(200);
  const { agent: admin } = await signInAs(app, 'admin');
  const read = async (query: string) => {
    const response = await admin.get(`/api/v1/admin/audit-logs?${query}`).expect(200);
    return paginatedSchema(auditEntrySchema).parse(data(response));
  };
  return { ...seeded, admin, read };
}

describe('the activity log', () => {
  it('shows who opened a client document, when, and which file', async () => {
    const f = await setUp();
    const before = Date.now();

    const { items } = await f.read('action=document.download');

    expect(items).toEqual([
      expect.objectContaining({
        user: expect.objectContaining({ name: f.clientUser.name, role: 'client' }) as unknown,
        action: 'document.download',
        entity: 'document',
        record: 'interim order.pdf',
        caseNumber: f.record.caseNumber,
        via: 'portal',
      }),
    ]);
    expect(Math.abs(before - Date.parse(items[0]?.at ?? ''))).toBeLessThan(60_000);
  });

  it('filters by person, record type, day and case', async () => {
    const f = await setUp();
    const today = karachiDate(new Date());
    const other = await seedCase();
    await (await signIn(app, other.lawyer)).get(`/api/v1/cases/${other.id}`).expect(200);

    const byUser = await f.read(`userId=${f.clientUser.id}`);
    expect(new Set(byUser.items.map((e) => e.user?.name))).toEqual(new Set([f.clientUser.name]));
    const documents = await f.read('entity=document');
    expect(documents.items.every((e) => e.entity === 'document')).toBe(true);
    expect((await f.read(`from=${today}&to=${today}`)).total).toBeGreaterThan(3);
    expect((await f.read('to=2020-01-01')).total).toBe(0);

    const ofCase = await f.read(`caseNumber=${f.record.caseNumber}&limit=100`);
    expect(ofCase.items.map((e) => e.action).sort()).toEqual([
      'document.create',
      'document.download',
    ]);
    expect((await f.read('caseNumber=1999-0001')).total).toBe(0);
  });

  it('offers the people and actions that appear, and cannot be written to', async () => {
    const f = await setUp();

    const response = await f.admin.get('/api/v1/admin/audit-logs/filters').expect(200);

    const filters = data<{ actions: string[]; users: { name: string }[] }>(response);
    expect(filters.actions).toContain('document.download');
    expect(filters.users.map((u) => u.name)).toContain(f.clientUser.name);
    await f.admin.post('/api/v1/admin/audit-logs').expect(404);
  });
});
