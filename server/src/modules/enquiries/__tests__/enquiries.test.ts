import { enquirySchema, paginatedSchema } from '@casebridge/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { useTestDatabase } from '../../../test/db.js';
import { browser, createTestApp, signInAs } from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/model.js';
import { EnquiryModel } from '../model.js';

useTestDatabase();

const app = createTestApp({ env: { ENQUIRY_RATE_LIMIT_MAX: '100', LOGIN_RATE_LIMIT_MAX: '100' } });

const FORM = {
  type: 'property',
  name: 'احمد رضا',
  email: 'Ahmed@Example.test',
  phone: '',
  message: 'I have a question about a rental agreement.',
};

const submit = (body: object, target = app) =>
  browser(target).post('/api/v1/public/enquiries').send(body);
const data = (response: { body: unknown }) =>
  (response.body as { data: Record<string, unknown> }).data;

describe('POST /public/enquiries', () => {
  it('saves a form enquiry as new and returns nothing about the record', async () => {
    const response = await submit({ ...FORM, status: 'closed', source: 'chatbot' }).expect(201);

    expect(response.body).toEqual({ data: { received: true } });
    const saved = await EnquiryModel.findOne().lean();
    expect(saved).toMatchObject({
      name: 'احمد رضا',
      email: 'ahmed@example.test',
      phone: null,
      status: 'new',
      source: 'form',
    });
    expect(await AuditLogModel.countDocuments({ action: 'enquiry.create' })).toBe(1);
  });

  it.each([
    ['type', 'divorce'],
    ['name', ''],
    ['email', 'nope'],
    ['phone', 'call me'],
    ['message', 'short'],
    ['message', 'x'.repeat(2001)],
  ])('rejects a bad %s', async (field, value) => {
    const response = await submit({ ...FORM, [field]: value }).expect(400);

    expect(JSON.stringify(response.body)).toContain(`body.${field}`);
    expect(await EnquiryModel.countDocuments()).toBe(0);
  });

  it('requires a trusted Origin', async () => {
    await request(app).post('/api/v1/public/enquiries').send(FORM).expect(403);
  });

  it('limits how many enquiries one address can send', async () => {
    const limited = createTestApp({ env: { ENQUIRY_RATE_LIMIT_MAX: '2' } });

    await submit(FORM, limited).expect(201);
    await submit(FORM, limited).expect(201);
    await submit(FORM, limited).expect(429);
  });
});

describe('staff inbox', () => {
  it('lists newest first, filtered by status, and logs a view', async () => {
    await submit(FORM).expect(201);
    await submit({ ...FORM, type: 'family', name: 'Second' }).expect(201);
    const { agent } = await signInAs(app, 'staff');

    const response = await agent.get('/api/v1/enquiries?status=new').expect(200);

    const page = paginatedSchema(enquirySchema.strict()).parse(data(response));
    expect(page.total).toBe(2);
    expect(page.items[0]?.name).toBe('Second');
    const family = await agent.get('/api/v1/enquiries?type=family').expect(200);
    expect(paginatedSchema(enquirySchema).parse(data(family)).total).toBe(1);

    await agent.get(`/api/v1/enquiries/${page.items[0]!.id}`).expect(200);
    expect(await AuditLogModel.countDocuments({ action: 'enquiry.view' })).toBe(1);
    await agent.get('/api/v1/enquiries/000000000000000000000001').expect(404);
    await agent.get('/api/v1/enquiries?status=bogus').expect(400);
  });

  it('lets Staff change the status, and Lawyers only read', async () => {
    await submit(FORM).expect(201);
    const id = (await EnquiryModel.findOne())!.id;
    const { agent: staff } = await signInAs(app, 'staff');
    const { agent: lawyer } = await signInAs(app, 'lawyer');

    await lawyer.get(`/api/v1/enquiries/${id}`).expect(200);
    await lawyer.patch(`/api/v1/enquiries/${id}`).send({ status: 'closed' }).expect(403);
    const updated = await staff
      .patch(`/api/v1/enquiries/${id}`)
      .send({ status: 'in_progress' })
      .expect(200);

    expect(enquirySchema.parse(data(updated).enquiry).status).toBe('in_progress');
    expect(await AuditLogModel.countDocuments({ action: 'enquiry.update' })).toBe(1);
    await staff.patch(`/api/v1/enquiries/${id}`).send({ status: 'bad' }).expect(400);
  });
});
