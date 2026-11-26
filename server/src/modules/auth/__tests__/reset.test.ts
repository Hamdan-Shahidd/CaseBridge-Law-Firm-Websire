import { apiErrorSchema } from '@casebridge/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuditLogModel } from '../../audit/model.js';
import { UserModel } from '../../users/model.js';
import { useTestDatabase } from '../../../test/db.js';
import {
  browser,
  createTestContext,
  createUser,
  MINUTE,
  signIn,
  signInAs,
  TEST_PASSWORD,
  useFakeClock,
} from '../../../test/helpers.js';

useTestDatabase();

afterEach(() => {
  vi.useRealTimers();
});

const NEW_PASSWORD = 'a brand new passphrase';
const errorCode = (body: unknown) => apiErrorSchema.parse(body).error.code;

function resetTokenFrom(text: string | undefined): string {
  const match = /\/reset-password#token=([A-Za-z0-9_-]{43})/.exec(text ?? '');
  if (!match?.[1]) throw new Error(`No reset link in email: ${text}`);
  return match[1];
}

async function requestReset(context: ReturnType<typeof createTestContext>, email: string) {
  const response = await browser(context.app)
    .post('/api/v1/auth/forgot-password')
    .send({ email })
    .expect(202);
  await context.notifier.idle();
  return response;
}

function reset(
  context: ReturnType<typeof createTestContext>,
  token: string,
  password = NEW_PASSWORD,
) {
  return browser(context.app).post('/api/v1/auth/reset-password').send({ token, password });
}

describe('POST /auth/forgot-password', () => {
  it('answers the same for known and unknown emails, and emails only the known one', async () => {
    const context = createTestContext();
    const user = await createUser();
    await createUser({ email: 'gone@example.test', isActive: false });

    const known = await requestReset(context, user.email);
    const unknown = await requestReset(context, 'nobody@example.test');
    const inactive = await requestReset(context, 'gone@example.test');

    expect(unknown.body).toEqual(known.body);
    expect(inactive.body).toEqual(known.body);
    expect(context.mailer.sent.map((message) => message.to)).toEqual([user.email]);
    expect(context.mailer.sent[0]?.text).toContain('http://localhost:5173/reset-password#token=');
  });

  it('makes an earlier link stop working', async () => {
    const context = createTestContext();
    const user = await createUser();
    await requestReset(context, user.email);
    const first = resetTokenFrom(context.mailer.sent[0]?.text);
    await requestReset(context, user.email);
    const second = resetTokenFrom(context.mailer.sent[1]?.text);

    await reset(context, first).expect(400);
    await reset(context, second).expect(200);
  });
});

describe('POST /auth/reset-password', () => {
  it('sets the new password, clears a lock, ends old sessions and signs in', async () => {
    const context = createTestContext();
    const user = await createUser();
    const oldBrowser = await signIn(context.app, user);
    await UserModel.updateOne(
      { _id: user._id },
      { failedLogins: 3, lockUntil: new Date(Date.now() + 10 * MINUTE) },
    );
    await requestReset(context, user.email);
    const token = resetTokenFrom(context.mailer.sent[0]?.text);

    const response = await reset(context, token).expect(200);
    await context.notifier.idle();

    expect(response.headers['set-cookie']).toBeDefined();
    await oldBrowser.get('/api/v1/auth/me').expect(401);
    const after = await UserModel.findById(user._id).lean();
    expect(after?.failedLogins).toBe(0);
    expect(after?.lockUntil ?? null).toBeNull();
    expect(context.mailer.sent.at(-1)?.subject).toMatch(/password was changed/i);
    expect(await AuditLogModel.countDocuments({ action: 'auth.password.reset' })).toBe(1);

    await browser(context.app)
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: TEST_PASSWORD })
      .expect(401);
    await browser(context.app)
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: NEW_PASSWORD })
      .expect(200);
  });

  it('expires after 30 minutes', async () => {
    const clock = useFakeClock();
    const context = createTestContext();
    const user = await createUser();
    await requestReset(context, user.email);
    const token = resetTokenFrom(context.mailer.sent[0]?.text);

    clock.advance(31 * MINUTE);
    const response = await reset(context, token).expect(400);

    expect(errorCode(response.body)).toBe('INVALID_LINK');
  });

  it('works only once', async () => {
    const context = createTestContext();
    const user = await createUser();
    await requestReset(context, user.email);
    const token = resetTokenFrom(context.mailer.sent[0]?.text);

    await reset(context, token).expect(200);
    await reset(context, token, 'yet another passphrase').expect(400);
  });

  it('refuses an invite link', async () => {
    const context = createTestContext();
    const { agent: admin } = await signInAs(context.app, 'admin');
    await admin
      .post('/api/v1/admin/users')
      .send({ name: 'New Person', email: 'new@example.test', role: 'staff' })
      .expect(201);
    await context.notifier.idle();
    const inviteToken = /#token=([A-Za-z0-9_-]{43})/.exec(
      context.mailer.sent.at(-1)?.text ?? '',
    )?.[1];

    await reset(context, inviteToken ?? '').expect(400);
  });
});
