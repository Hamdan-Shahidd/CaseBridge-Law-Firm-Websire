import { apiErrorSchema, userSchema } from '@casebridge/shared';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuditLogModel } from '../../audit/model.js';
import { UserModel } from '../../users/model.js';
import { useTestDatabase } from '../../../test/db.js';
import {
  browser,
  createTestContext,
  createUser,
  findSetCookie,
  MINUTE,
  TEST_PASSWORD,
  useFakeClock,
} from '../../../test/helpers.js';

useTestDatabase();

afterEach(() => {
  vi.useRealTimers();
});

const LOGIN = '/api/v1/auth/login';

function login(context: ReturnType<typeof createTestContext>, email: string, password: string) {
  return browser(context.app).post(LOGIN).send({ email, password });
}

describe('successful login', () => {
  it('sets both session cookies with safe flags and returns the user', async () => {
    const context = createTestContext();
    const user = await createUser({ role: 'lawyer' });

    const response = await login(context, user.email, TEST_PASSWORD).expect(200);

    const access = findSetCookie(response, 'cb_at');
    const refresh = findSetCookie(response, 'cb_rt');
    expect(access).toMatch(/HttpOnly/i);
    expect(access).toMatch(/SameSite=Lax/i);
    expect(access).toMatch(/Path=\/;/);
    expect(access).toMatch(/Max-Age=604800/);
    expect(access).not.toMatch(/Secure/i);
    expect(refresh).toMatch(/HttpOnly/i);
    expect(refresh).toMatch(/SameSite=Strict/i);
    expect(refresh).toMatch(/Path=\/api\/v1\/auth/);
    expect(refresh).toMatch(/Max-Age=604800/);

    const { data } = response.body as { data: { user: unknown } };
    expect(userSchema.strict().parse(data.user)).toMatchObject({
      email: user.email,
      role: 'lawyer',
      status: 'active',
    });
    expect(response.text).not.toMatch(/passwordHash|\$2[aby]\$/);
  });

  it('marks cookies Secure in production', async () => {
    const context = createTestContext({ env: { NODE_ENV: 'production' } });
    const user = await createUser();

    const response = await login(context, user.email, TEST_PASSWORD).expect(200);

    expect(findSetCookie(response, 'cb_at')).toMatch(/Secure/i);
    expect(findSetCookie(response, 'cb_rt')).toMatch(/Secure/i);
  });

  it('ignores the case and spacing of the email', async () => {
    const context = createTestContext();
    const user = await createUser({ email: 'ayesha.khan@example.test' });

    await login(context, '  Ayesha.Khan@Example.TEST ', TEST_PASSWORD).expect(200);
    expect(user.email).toBe('ayesha.khan@example.test');
  });

  it('writes an audit entry', async () => {
    const context = createTestContext();
    const user = await createUser();

    await login(context, user.email, TEST_PASSWORD).expect(200);

    expect(await AuditLogModel.countDocuments({ action: 'auth.login', userId: user._id })).toBe(1);
  });
});

describe('failed login', () => {
  it('gives the same answer for every kind of failure', async () => {
    const context = createTestContext();
    const active = await createUser();
    const invited = await createUser({ password: null });
    const inactive = await createUser({ isActive: false });

    const responses = await Promise.all([
      login(context, active.email, 'wrong password!'),
      login(context, 'nobody@example.test', TEST_PASSWORD),
      login(context, invited.email, TEST_PASSWORD),
      login(context, inactive.email, TEST_PASSWORD),
    ]);

    for (const response of responses) {
      expect(response.status).toBe(401);
      expect(response.body).toEqual(responses[0]?.body);
      expect(findSetCookie(response, 'cb_at')).toBeUndefined();
    }
    expect(apiErrorSchema.parse(responses[0]?.body).error.code).toBe('INVALID_CREDENTIALS');
  });

  it('refuses a login without the trusted Origin header', async () => {
    const context = createTestContext();
    const user = await createUser();

    await request(context.app)
      .post(LOGIN)
      .send({ email: user.email, password: TEST_PASSWORD })
      .expect(403);
  });

  it('rejects an invalid body with 400', async () => {
    const context = createTestContext();

    await browser(context.app).post(LOGIN).send({ email: 'not an email' }).expect(400);
  });

  it('rate limits repeated attempts from one address', async () => {
    const context = createTestContext({ env: { LOGIN_RATE_LIMIT_MAX: '3' } });

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await login(context, 'nobody@example.test', 'whatever').expect(401);
    }
    await login(context, 'nobody@example.test', 'whatever').expect(429);
  });
});

describe('account lock', () => {
  it('locks for 15 minutes after 5 failures, even for the right password', async () => {
    const clock = useFakeClock();
    const context = createTestContext();
    const user = await createUser();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await login(context, user.email, 'wrong password!').expect(401);
    }
    const locked = await login(context, user.email, TEST_PASSWORD).expect(401);
    expect(apiErrorSchema.parse(locked.body).error.code).toBe('INVALID_CREDENTIALS');

    clock.advance(14 * MINUTE);
    await login(context, user.email, TEST_PASSWORD).expect(401);

    clock.advance(2 * MINUTE);
    await login(context, user.email, TEST_PASSWORD).expect(200);
    const after = await UserModel.findById(user._id).lean();
    expect(after?.failedLogins).toBe(0);
    expect(after?.lockUntil ?? null).toBeNull();
  });

  it('emails the owner and writes one audit entry when the account locks', async () => {
    const context = createTestContext();
    const user = await createUser();

    for (let attempt = 0; attempt < 6; attempt += 1) {
      await login(context, user.email, 'wrong password!').expect(401);
    }
    await context.notifier.idle();

    expect(await AuditLogModel.countDocuments({ action: 'auth.locked', userId: user._id })).toBe(1);
    expect(context.mailer.sent).toHaveLength(1);
    expect(context.mailer.sent[0]).toMatchObject({ to: user.email });
    expect(context.mailer.sent[0]?.text).toContain('http://localhost:5173/forgot-password');
  });

  it('locks exactly once under 20 parallel wrong attempts', async () => {
    const context = createTestContext({ env: { LOGIN_RATE_LIMIT_MAX: '100' } });
    const user = await createUser();

    await Promise.all(
      Array.from({ length: 20 }, () => login(context, user.email, 'wrong password!')),
    );
    await context.notifier.idle();

    const after = await UserModel.findById(user._id).lean();
    expect(after?.lockUntil).toBeInstanceOf(Date);
    expect(await AuditLogModel.countDocuments({ action: 'auth.locked' })).toBe(1);
    expect(context.mailer.sent).toHaveLength(1);
  });

  it('resets the failure count after a successful login', async () => {
    const context = createTestContext();
    const user = await createUser();

    for (let attempt = 0; attempt < 4; attempt += 1) {
      await login(context, user.email, 'wrong password!').expect(401);
    }
    await login(context, user.email, TEST_PASSWORD).expect(200);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await login(context, user.email, 'wrong password!').expect(401);
    }

    await login(context, user.email, TEST_PASSWORD).expect(200);
  });
});
