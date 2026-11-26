import { apiErrorSchema } from '@casebridge/shared';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserModel } from '../../modules/users/model.js';
import { useTestDatabase } from '../../test/db.js';
import {
  createTestContext,
  createUser,
  MINUTE,
  signIn,
  signInAs,
  useFakeClock,
} from '../../test/helpers.js';

useTestDatabase();

const { app, env } = createTestContext();
const errorCode = (body: unknown) => apiErrorSchema.parse(body).error.code;

afterEach(() => {
  vi.useRealTimers();
});

function withAccessToken(token: string) {
  return request(app).get('/api/v1/auth/me').set('Cookie', `cb_at=${token}`);
}

describe('requireAuth', () => {
  it('rejects a request with no session', async () => {
    const response = await request(app).get('/api/v1/auth/me').expect(401);

    expect(errorCode(response.body)).toBe('UNAUTHENTICATED');
  });

  it('rejects a malformed token', async () => {
    const response = await withAccessToken('not-a-jwt').expect(401);

    expect(errorCode(response.body)).toBe('UNAUTHENTICATED');
  });

  it('reports an expired token so the client can refresh', async () => {
    const clock = useFakeClock();
    const { agent } = await signInAs(app, 'staff');

    clock.advance(16 * MINUTE);
    const response = await agent.get('/api/v1/auth/me').expect(401);

    expect(errorCode(response.body)).toBe('TOKEN_EXPIRED');
  });

  it.each([
    ['a different secret', { secret: 'some-other-secret-that-is-also-long-enough', options: {} }],
    ['the wrong audience', { secret: undefined, options: { audience: 'someone-else' } }],
    ['the wrong issuer', { secret: undefined, options: { issuer: 'someone-else' } }],
  ])('rejects a token signed with %s', async (_name, { secret, options }) => {
    const user = await createUser();
    const token = jwt.sign({ sv: user.sessionVersion }, secret ?? env.JWT_ACCESS_SECRET, {
      algorithm: 'HS256',
      subject: user.id,
      audience: 'casebridge',
      issuer: 'casebridge-api',
      expiresIn: '15m',
      ...options,
    });

    await withAccessToken(token).expect(401);
  });

  it('rejects an unsigned token', async () => {
    const user = await createUser();
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: user.id,
        sv: user.sessionVersion,
        aud: 'casebridge',
        iss: 'casebridge-api',
        exp: Math.floor(Date.now() / 1000) + 600,
      }),
    ).toString('base64url');

    await withAccessToken(`${header}.${payload}.`).expect(401);
  });

  it('locks out a user deactivated after signing in, on the next request', async () => {
    const { agent, user } = await signInAs(app, 'staff');
    await agent.get('/api/v1/auth/me').expect(200);

    await UserModel.updateOne({ _id: user._id }, { isActive: false });

    await agent.get('/api/v1/auth/me').expect(401);
  });

  it('ends existing sessions when the session version changes', async () => {
    const { agent, user } = await signInAs(app, 'staff');

    await UserModel.updateOne({ _id: user._id }, { $inc: { sessionVersion: 1 } });

    await agent.get('/api/v1/auth/me').expect(401);
  });
});

describe('requireRole', () => {
  it('returns 403 for a signed-in user without the role', async () => {
    const { agent } = await signInAs(app, 'staff');

    const response = await agent.get('/api/v1/admin/users').expect(403);

    expect(errorCode(response.body)).toBe('FORBIDDEN');
  });

  it('uses the role stored now, not the one at sign-in', async () => {
    const user = await createUser({ role: 'staff' });
    const agent = await signIn(app, user);
    await agent.get('/api/v1/admin/users').expect(403);

    await UserModel.updateOne({ _id: user._id }, { role: 'admin' });
    await agent.get('/api/v1/admin/users').expect(200);

    await UserModel.updateOne({ _id: user._id }, { role: 'client' });
    await agent.get('/api/v1/admin/users').expect(403);
  });
});

describe('requireTrustedOrigin', () => {
  it('refuses a state-changing request without a trusted Origin', async () => {
    await request(app).post('/api/v1/auth/logout').expect(403);
    await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', 'https://evil.example')
      .expect(403);
  });

  it('allows reads without an Origin header', async () => {
    await request(app).get('/api/v1/auth/me').expect(401);
  });
});
