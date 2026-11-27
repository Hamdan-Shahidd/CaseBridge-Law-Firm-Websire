import {
  adminArticleSchema,
  adminLawyerProfileSchema,
  adminPracticeAreaSchema,
  paginatedSchema,
} from '@casebridge/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { useTestDatabase } from '../../../test/db.js';
import { createTestApp, createUser, signInAs } from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/model.js';
import { LawyerProfileModel } from '../../lawyers/model.js';

useTestDatabase();

const app = createTestApp({ env: { LOGIN_RATE_LIMIT_MAX: '100' } });
const data = (response: { body: unknown }) =>
  (response.body as { data: Record<string, unknown> }).data;
const audits = (action: string) => AuditLogModel.countDocuments({ action });

const AREA = { name: { en: 'Tax law', ur: '' }, description: 'Tax questions.', order: '4' };

describe('admin practice areas', () => {
  it('adds an area that is public at once, with a web address made from its name', async () => {
    const { agent } = await signInAs(app, 'admin');

    const created = await agent.post('/api/v1/admin/practice-areas').send(AREA).expect(201);

    const area = adminPracticeAreaSchema.parse(data(created).practiceArea);
    expect(area).toMatchObject({ slug: 'tax-law', order: 4, isActive: true, name: { ur: null } });
    await request(app).get('/api/v1/public/practice-areas/tax-law').expect(200);
    expect(await audits('practiceArea.create')).toBe(1);
  });

  it('asks for a web address when the name has no Latin letters', async () => {
    const { agent } = await signInAs(app, 'admin');

    const response = await agent
      .post('/api/v1/admin/practice-areas')
      .send({ name: { en: 'ٹیکس' }, description: 'x' })
      .expect(400);

    expect(JSON.stringify(response.body)).toContain('body.slug');
  });

  it('refuses a web address that is taken', async () => {
    const { agent } = await signInAs(app, 'admin');
    await agent.post('/api/v1/admin/practice-areas').send(AREA).expect(201);

    const response = await agent.post('/api/v1/admin/practice-areas').send(AREA).expect(409);

    expect(response.body).toMatchObject({ error: { code: 'SLUG_TAKEN' } });
  });

  it('edits, hides and restores an area', async () => {
    const { agent } = await signInAs(app, 'admin');
    const created = await agent.post('/api/v1/admin/practice-areas').send(AREA).expect(201);
    const { id } = adminPracticeAreaSchema.parse(data(created).practiceArea);

    await agent
      .patch(`/api/v1/admin/practice-areas/${id}`)
      .send({ description: 'Updated.' })
      .expect(200);
    await agent.post(`/api/v1/admin/practice-areas/${id}/deactivate`).expect(200);
    await request(app).get('/api/v1/public/practice-areas/tax-law').expect(404);
    const list = await agent.get('/api/v1/admin/practice-areas').expect(200);
    expect(paginatedSchema(adminPracticeAreaSchema).parse(data(list)).total).toBe(1);
    await agent.post(`/api/v1/admin/practice-areas/${id}/reactivate`).expect(200);
    await request(app).get('/api/v1/public/practice-areas/tax-law').expect(200);
    expect(await audits('practiceArea.update')).toBe(1);
  });

  it('rejects bad input and unknown ids', async () => {
    const { agent } = await signInAs(app, 'admin');

    await agent.post('/api/v1/admin/practice-areas').send({}).expect(400);
    await agent
      .patch('/api/v1/admin/practice-areas/000000000000000000000001')
      .send({ description: 'x' })
      .expect(404);
    await agent.patch('/api/v1/admin/practice-areas/000000000000000000000001').send({}).expect(400);
  });
});

describe('admin lawyer profiles', () => {
  async function setup() {
    const { agent } = await signInAs(app, 'admin');
    const lawyer = await createUser({ role: 'lawyer', name: 'Zara Iqbal' });
    const area = adminPracticeAreaSchema.parse(
      data(await agent.post('/api/v1/admin/practice-areas').send(AREA).expect(201)).practiceArea,
    );
    return { agent, lawyer, area };
  }

  it('creates a draft profile from line lists, then publishes it', async () => {
    const { agent, lawyer, area } = await setup();

    const created = await agent
      .post('/api/v1/admin/lawyer-profiles')
      .send({
        userId: lawyer.id,
        city: ' Multan ',
        practiceAreaIds: [area.id],
        courts: 'District Courts, Multan\n\n  Lahore High Court  ',
        education: 'LL.B.',
        languages: 'Urdu\nSaraiki',
      })
      .expect(201);

    const profile = adminLawyerProfileSchema.parse(data(created).profile);
    expect(profile).toMatchObject({
      slug: 'zara-iqbal',
      city: 'Multan',
      courts: ['District Courts, Multan', 'Lahore High Court'],
      isPublished: false,
    });
    await request(app).get('/api/v1/public/lawyers/zara-iqbal').expect(404);

    await agent.post(`/api/v1/admin/lawyer-profiles/${profile.id}/publish`).expect(200);
    await request(app).get('/api/v1/public/lawyers/zara-iqbal').expect(200);
    await request(app).get('/api/v1/public/lawyers?city=multan').expect(200);

    await agent.post(`/api/v1/admin/lawyer-profiles/${profile.id}/unpublish`).expect(200);
    await request(app).get('/api/v1/public/lawyers/zara-iqbal').expect(404);
    expect(await audits('lawyerProfile.publish')).toBe(1);
  });

  it('refuses non-lawyers, a second profile and unknown practice areas', async () => {
    const { agent, lawyer } = await setup();
    const staff = await createUser({ role: 'staff' });
    const body = { city: 'Lahore' };

    await agent
      .post('/api/v1/admin/lawyer-profiles')
      .send({ ...body, userId: staff.id })
      .expect(409);
    await agent
      .post('/api/v1/admin/lawyer-profiles')
      .send({ ...body, userId: lawyer.id, practiceAreaIds: ['000000000000000000000001'] })
      .expect(400);
    await agent
      .post('/api/v1/admin/lawyer-profiles')
      .send({ ...body, userId: lawyer.id })
      .expect(201);
    const again = await agent
      .post('/api/v1/admin/lawyer-profiles')
      .send({ ...body, userId: lawyer.id, slug: 'other' })
      .expect(409);
    expect(again.body).toMatchObject({ error: { code: 'PROFILE_EXISTS' } });
    await agent.post('/api/v1/admin/lawyer-profiles').send({ userId: '', city: '' }).expect(400);
  });

  it('updates the city used by the filter', async () => {
    const { agent, lawyer } = await setup();
    const created = await agent
      .post('/api/v1/admin/lawyer-profiles')
      .send({ userId: lawyer.id, city: 'Lahore' })
      .expect(201);
    const { id } = adminLawyerProfileSchema.parse(data(created).profile);

    await agent.patch(`/api/v1/admin/lawyer-profiles/${id}`).send({ city: 'Karachi' }).expect(200);

    expect((await LawyerProfileModel.findById(id).lean())?.cityKey).toBe('karachi');
  });
});

describe('admin articles', () => {
  const ARTICLE = { title: 'Court fees', body: 'General information about fees.' };

  async function draftBy(role: 'staff' | 'admin' | 'lawyer') {
    const author = await signInAs(app, role);
    const created = await author.agent.post('/api/v1/admin/articles').send(ARTICLE).expect(201);
    return { ...author, article: adminArticleSchema.parse(data(created).article) };
  }

  it('lets Staff write a draft that only an Admin can publish', async () => {
    const { agent: staff, article } = await draftBy('staff');
    expect(article).toMatchObject({ status: 'draft', slug: 'court-fees', publishedAt: null });
    await request(app).get('/api/v1/public/articles/court-fees').expect(404);
    await staff.post(`/api/v1/admin/articles/${article.id}/publish`).expect(403);

    const { agent: admin } = await signInAs(app, 'admin');
    await admin.post(`/api/v1/admin/articles/${article.id}/publish`).expect(200);

    await request(app).get('/api/v1/public/articles/court-fees').expect(200);
    expect(await audits('article.publish')).toBe(1);
  });

  it('stops Staff changing a published article', async () => {
    const { agent: staff, article } = await draftBy('staff');
    await staff.patch(`/api/v1/admin/articles/${article.id}`).send({ title: 'Fees' }).expect(200);
    const { agent: admin } = await signInAs(app, 'admin');
    await admin.post(`/api/v1/admin/articles/${article.id}/publish`).expect(200);

    await staff.patch(`/api/v1/admin/articles/${article.id}`).send({ title: 'No' }).expect(403);
    await admin.patch(`/api/v1/admin/articles/${article.id}`).send({ title: 'Yes' }).expect(200);
  });

  it('keeps the first publication date through unpublishing', async () => {
    const { agent: admin, article } = await draftBy('admin');
    const first = await admin.post(`/api/v1/admin/articles/${article.id}/publish`).expect(200);
    const date = adminArticleSchema.parse(data(first).article).publishedAt;
    await admin.post(`/api/v1/admin/articles/${article.id}/unpublish`).expect(200);
    await request(app).get('/api/v1/public/articles/court-fees').expect(404);
    const second = await admin.post(`/api/v1/admin/articles/${article.id}/publish`).expect(200);

    expect(adminArticleSchema.parse(data(second).article).publishedAt).toBe(date);
  });

  it('lists drafts for the team and filters by status', async () => {
    const { agent } = await draftBy('lawyer');

    const drafts = await agent.get('/api/v1/admin/articles?status=draft').expect(200);
    const published = await agent.get('/api/v1/admin/articles?status=published').expect(200);

    expect(paginatedSchema(adminArticleSchema).parse(data(drafts)).total).toBe(1);
    expect(paginatedSchema(adminArticleSchema).parse(data(published)).total).toBe(0);
    await agent.get('/api/v1/admin/articles?status=nonsense').expect(400);
  });

  it('refuses a duplicate web address and an empty article', async () => {
    const { agent } = await draftBy('staff');
    await agent.post('/api/v1/admin/articles').send(ARTICLE).expect(409);
    await agent.post('/api/v1/admin/articles').send({ title: '', body: '' }).expect(400);
  });
});
