import { apiErrorSchema, userSchema } from '@casebridge/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuditLogModel } from '../../audit/model.js';
import { UserModel } from '../model.js';
import { useTestDatabase } from '../../../test/db.js';
import { browser, createTestContext, DAY, signInAs, useFakeClock } from '../../../test/helpers.js';

useTestDatabase();

afterEach(() => {
  vi.useRealTimers();
});

const errorCode = (body: unknown) => apiErrorSchema.parse(body).error.code;
const NEW_PASSWORD = 'a long new passphrase';

function tokenFromEmail(text: string | undefined): string {
  const match = /\/accept-invite#token=([A-Za-z0-9_-]{43})/.exec(text ?? '');
  if (!match?.[1]) throw new Error(`No invite link in email: ${text}`);
  return match[1];
}

async function inviteStaff(context = createTestContext()) {
  const { agent: admin, user: adminUser } = await signInAs(context.app, 'admin');
  const response = await admin
    .post('/api/v1/admin/users')
    .send({ name: 'Bilal Ahmed', email: 'Bilal@Example.test', role: 'staff' })
    .expect(201);
  await context.notifier.idle();
  const { data } = response.body as { data: { user: unknown } };
  return {
    context,
    admin,
    adminUser,
    user: userSchema.parse(data.user),
    token: tokenFromEmail(context.mailer.sent.at(-1)?.text),
  };
}

describe('POST /admin/users', () => {
  it('creates an invited user and emails a one-time link', async () => {
    const { context, user, adminUser } = await inviteStaff();

    expect(user).toMatchObject({ email: 'bilal@example.test', role: 'staff', status: 'invited' });
    expect(context.mailer.sent.at(-1)?.to).toBe('bilal@example.test');
    expect(context.mailer.sent.at(-1)?.text).toContain(
      'http://localhost:5173/accept-invite#token=',
    );
    expect(
      await AuditLogModel.countDocuments({
        action: 'user.create',
        userId: adminUser._id,
        entityId: user.id,
      }),
    ).toBe(1);
  });

  it('refuses an email that is already in use, whatever its case', async () => {
    const { admin } = await inviteStaff();

    const response = await admin
      .post('/api/v1/admin/users')
      .send({ name: 'Someone Else', email: 'BILAL@example.test', role: 'client' })
      .expect(409);

    expect(errorCode(response.body)).toBe('EMAIL_TAKEN');
  });

  it('is for Admins only', async () => {
    const context = createTestContext();
    const { agent } = await signInAs(context.app, 'staff');

    await agent
      .post('/api/v1/admin/users')
      .send({ name: 'X Y', email: 'x@example.test', role: 'staff' })
      .expect(403);
  });
});

describe('POST /auth/accept-invite', () => {
  it('sets the password and signs the user in', async () => {
    const { context, token, user } = await inviteStaff();
    const invitee = browser(context.app);

    await invitee
      .post('/api/v1/auth/accept-invite')
      .send({ token, password: NEW_PASSWORD })
      .expect(200);

    const me = await invitee.get('/api/v1/auth/me').expect(200);
    expect(me.body).toMatchObject({ data: { user: { id: user.id, status: 'active' } } });
    expect(
      await AuditLogModel.countDocuments({ action: 'auth.invite.accepted', userId: user.id }),
    ).toBe(1);
    await browser(context.app)
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: NEW_PASSWORD })
      .expect(200);
  });

  it('works only once', async () => {
    const { context, token } = await inviteStaff();
    await browser(context.app)
      .post('/api/v1/auth/accept-invite')
      .send({ token, password: NEW_PASSWORD })
      .expect(200);

    const again = await browser(context.app)
      .post('/api/v1/auth/accept-invite')
      .send({ token, password: 'another long passphrase' })
      .expect(400);

    expect(errorCode(again.body)).toBe('INVALID_LINK');
  });

  it('expires after 7 days', async () => {
    const clock = useFakeClock();
    const { context, token } = await inviteStaff();

    clock.advance(7 * DAY + 1000);

    await browser(context.app)
      .post('/api/v1/auth/accept-invite')
      .send({ token, password: NEW_PASSWORD })
      .expect(400);
  });

  it('keeps the link usable after a weak password is refused', async () => {
    const { context, token } = await inviteStaff();

    await browser(context.app)
      .post('/api/v1/auth/accept-invite')
      .send({ token, password: 'short' })
      .expect(400);
    await browser(context.app)
      .post('/api/v1/auth/accept-invite')
      .send({ token, password: 'bilal@example.test' })
      .expect(400);

    await browser(context.app)
      .post('/api/v1/auth/accept-invite')
      .send({ token, password: NEW_PASSWORD })
      .expect(200);
  });

  it('refuses a password-reset link', async () => {
    const { context, token, user } = await inviteStaff();
    await browser(context.app)
      .post('/api/v1/auth/accept-invite')
      .send({ token, password: NEW_PASSWORD })
      .expect(200);
    await browser(context.app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: user.email })
      .expect(202);
    await context.notifier.idle();
    const resetToken = /#token=([A-Za-z0-9_-]{43})/.exec(
      context.mailer.sent.at(-1)?.text ?? '',
    )?.[1];

    await browser(context.app)
      .post('/api/v1/auth/accept-invite')
      .send({ token: resetToken, password: 'another long passphrase' })
      .expect(400);
  });
});

describe('POST /admin/users/:id/resend-invite', () => {
  it('replaces the old link', async () => {
    const { context, admin, token: oldToken, user } = await inviteStaff();

    await admin.post(`/api/v1/admin/users/${user.id}/resend-invite`).expect(204);
    await context.notifier.idle();
    const newToken = tokenFromEmail(context.mailer.sent.at(-1)?.text);

    await browser(context.app)
      .post('/api/v1/auth/accept-invite')
      .send({ token: oldToken, password: NEW_PASSWORD })
      .expect(400);
    await browser(context.app)
      .post('/api/v1/auth/accept-invite')
      .send({ token: newToken, password: NEW_PASSWORD })
      .expect(200);
    expect(await AuditLogModel.countDocuments({ action: 'user.invite.resent' })).toBe(1);
  });

  it('refuses a user who has already set a password', async () => {
    const { context, admin, token, user } = await inviteStaff();
    await browser(context.app)
      .post('/api/v1/auth/accept-invite')
      .send({ token, password: NEW_PASSWORD })
      .expect(200);

    const response = await admin.post(`/api/v1/admin/users/${user.id}/resend-invite`).expect(409);

    expect(errorCode(response.body)).toBe('ALREADY_ACTIVE');
    expect((await UserModel.findById(user.id).lean())?.passwordHash).toBeTruthy();
  });
});
