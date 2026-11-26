import { apiErrorSchema, paginatedSchema, userSchema } from '@casebridge/shared';
import { describe, expect, it } from 'vitest';
import { AuditLogModel } from '../../audit/model.js';
import { UserModel } from '../model.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestContext, createUser, signIn, signInAs } from '../../../test/helpers.js';

useTestDatabase();

const { app } = createTestContext({ env: { LOGIN_RATE_LIMIT_MAX: '100' } });
const pageSchema = paginatedSchema(userSchema.strict());
const errorCode = (body: unknown) => apiErrorSchema.parse(body).error.code;

describe('GET /admin/users', () => {
  it('pages through users and caps the page size', async () => {
    const { agent } = await signInAs(app, 'admin');
    await Promise.all(Array.from({ length: 24 }, () => createUser({ role: 'client' })));

    const second = await agent.get('/api/v1/admin/users?page=2&limit=10').expect(200);
    const capped = await agent.get('/api/v1/admin/users?limit=500').expect(200);

    const page = pageSchema.parse((second.body as { data: unknown }).data);
    expect(page).toMatchObject({ page: 2, limit: 10, total: 25 });
    expect(page.items).toHaveLength(10);
    expect(pageSchema.parse((capped.body as { data: unknown }).data).limit).toBe(100);
    expect(second.text).not.toMatch(/passwordHash|sessionVersion/);
  });

  it('filters by role and searches by name or email', async () => {
    const { agent } = await signInAs(app, 'admin');
    await createUser({ role: 'lawyer', name: 'Sana Iqbal', email: 'sana@example.test' });
    await createUser({ role: 'lawyer', name: 'Usman Tariq' });
    await createUser({ role: 'client', name: 'Sana Client' });

    const lawyers = await agent.get('/api/v1/admin/users?role=lawyer').expect(200);
    const search = await agent.get('/api/v1/admin/users?q=sana').expect(200);
    const regexChars = await agent.get('/api/v1/admin/users?q=.*').expect(200);

    expect(pageSchema.parse((lawyers.body as { data: unknown }).data).total).toBe(2);
    expect(pageSchema.parse((search.body as { data: unknown }).data).total).toBe(2);
    expect(pageSchema.parse((regexChars.body as { data: unknown }).data).total).toBe(0);
  });
});

describe('GET /admin/users/:id', () => {
  it('returns one user and records the view', async () => {
    const { agent, user: admin } = await signInAs(app, 'admin');
    const target = await createUser({ role: 'staff' });

    const response = await agent.get(`/api/v1/admin/users/${target.id}`).expect(200);

    expect(
      userSchema.strict().parse((response.body as { data: { user: unknown } }).data.user).id,
    ).toBe(target.id);
    expect(
      await AuditLogModel.countDocuments({
        action: 'user.view',
        userId: admin._id,
        entityId: target.id,
      }),
    ).toBe(1);
  });

  it('returns 404 for an unknown id and 400 for a malformed one', async () => {
    const { agent } = await signInAs(app, 'admin');

    await agent.get('/api/v1/admin/users/000000000000000000000001').expect(404);
    await agent.get('/api/v1/admin/users/not-an-id').expect(400);
  });
});

describe('PATCH /admin/users/:id', () => {
  it('changes details, and a role change ends the user’s sessions', async () => {
    const { agent } = await signInAs(app, 'admin');
    const target = await createUser({ role: 'staff' });
    const targetBrowser = await signIn(app, target);

    await agent
      .patch(`/api/v1/admin/users/${target.id}`)
      .send({ name: 'Renamed Person' })
      .expect(200);
    await targetBrowser.get('/api/v1/auth/me').expect(200);

    const response = await agent
      .patch(`/api/v1/admin/users/${target.id}`)
      .send({ role: 'lawyer' })
      .expect(200);

    expect(response.body).toMatchObject({
      data: { user: { role: 'lawyer', name: 'Renamed Person' } },
    });
    await targetBrowser.get('/api/v1/auth/me').expect(401);
    expect(await AuditLogModel.countDocuments({ action: 'user.update' })).toBe(2);
  });

  it('rejects an empty change and unknown fields cannot slip through', async () => {
    const { agent } = await signInAs(app, 'admin');
    const target = await createUser({ role: 'staff' });

    await agent.patch(`/api/v1/admin/users/${target.id}`).send({}).expect(400);
    await agent
      .patch(`/api/v1/admin/users/${target.id}`)
      .send({ name: 'Still Staff', passwordHash: 'x', isActive: false })
      .expect(200);

    const after = await UserModel.findById(target.id).lean();
    expect(after?.isActive).toBe(true);
    expect(after?.passwordHash).toBe(target.passwordHash);
  });

  it('will not remove the last Admin', async () => {
    const { agent, user: admin } = await signInAs(app, 'admin');

    const response = await agent
      .patch(`/api/v1/admin/users/${admin.id}`)
      .send({ role: 'staff' })
      .expect(409);

    expect(errorCode(response.body)).toBe('LAST_ADMIN');
  });
});

describe('deactivate and reactivate', () => {
  it('ends the user’s sessions at once and blocks login', async () => {
    const { agent } = await signInAs(app, 'admin');
    const target = await createUser({ role: 'lawyer' });
    const targetBrowser = await signIn(app, target);

    const response = await agent.post(`/api/v1/admin/users/${target.id}/deactivate`).expect(200);

    expect(response.body).toMatchObject({ data: { user: { status: 'deactivated' } } });
    await targetBrowser.get('/api/v1/auth/me').expect(401);
    await targetBrowser.post('/api/v1/auth/refresh').expect(401);
    expect(await AuditLogModel.countDocuments({ action: 'user.deactivate' })).toBe(1);

    await agent.post(`/api/v1/admin/users/${target.id}/reactivate`).expect(200);
    await signIn(app, target);
  });

  it('will not let an Admin deactivate themselves', async () => {
    const { agent, user: admin } = await signInAs(app, 'admin');

    const response = await agent.post(`/api/v1/admin/users/${admin.id}/deactivate`).expect(409);

    expect(errorCode(response.body)).toBe('CANNOT_DEACTIVATE_SELF');
  });
});
