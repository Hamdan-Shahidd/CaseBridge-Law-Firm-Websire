import { apiErrorSchema, userSchema } from '@casebridge/shared';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuditLogModel } from '../../audit/model.js';
import { UserModel } from '../../users/model.js';
import { SessionModel } from '../session.model.js';
import { hashToken } from '../tokens.js';
import { useTestDatabase } from '../../../test/db.js';
import {
  cookieFrom,
  createTestContext,
  createUser,
  DAY,
  findSetCookie,
  signIn,
  TEST_PASSWORD,
  TRUSTED_ORIGIN,
  useFakeClock,
} from '../../../test/helpers.js';

useTestDatabase();

afterEach(() => {
  vi.useRealTimers();
});

const { app } = createTestContext();
const errorCode = (body: unknown) => apiErrorSchema.parse(body).error.code;

async function loginTokens() {
  const user = await createUser();
  const response = await request(app)
    .post('/api/v1/auth/login')
    .set('Origin', TRUSTED_ORIGIN)
    .send({ email: user.email, password: TEST_PASSWORD })
    .expect(200);
  return { user, access: cookieFrom(response, 'cb_at')!, refresh: cookieFrom(response, 'cb_rt')! };
}

function refreshWith(token: string) {
  return request(app)
    .post('/api/v1/auth/refresh')
    .set('Origin', TRUSTED_ORIGIN)
    .set('Cookie', `cb_rt=${token}`);
}

describe('POST /auth/refresh', () => {
  it('rotates the refresh token and issues a new access token', async () => {
    const { refresh } = await loginTokens();

    const response = await refreshWith(refresh).expect(200);

    // Two access tokens signed in the same second can be identical, so only presence is checked.
    expect(cookieFrom(response, 'cb_at')).toBeTruthy();
    const newRefresh = cookieFrom(response, 'cb_rt');
    expect(newRefresh).toBeTruthy();
    expect(newRefresh).not.toBe(refresh);
    const old = await SessionModel.findOne({ tokenHash: hashToken(refresh) }).lean();
    expect(old?.usedAt).toBeInstanceOf(Date);
  });

  it('treats a second tab refreshing at the same moment as a race, not theft', async () => {
    const { refresh } = await loginTokens();
    const first = await refreshWith(refresh).expect(200);

    const second = await refreshWith(refresh).expect(401);

    expect(errorCode(second.body)).toBe('REFRESH_RACE');
    await refreshWith(cookieFrom(first, 'cb_rt')!).expect(200);
  });

  it('revokes the whole session when an old token is reused later', async () => {
    const clock = useFakeClock();
    const { refresh, user } = await loginTokens();
    const first = await refreshWith(refresh).expect(200);

    clock.advance(11_000);
    await refreshWith(refresh).expect(401);

    await refreshWith(cookieFrom(first, 'cb_rt')!).expect(401);
    expect(
      await AuditLogModel.countDocuments({ action: 'auth.refresh.reused', userId: user._id }),
    ).toBe(1);
  });

  it('expires a token unused for 7 days', async () => {
    const clock = useFakeClock();
    const { refresh } = await loginTokens();

    clock.advance(7 * DAY + 1000);

    await refreshWith(refresh).expect(401);
  });

  it('ends the session 30 days after login, however often it is refreshed', async () => {
    const clock = useFakeClock();
    let { refresh } = await loginTokens();

    for (let refreshCount = 0; refreshCount < 4; refreshCount += 1) {
      clock.advance(6 * DAY);
      const response = await refreshWith(refresh).expect(200);
      refresh = cookieFrom(response, 'cb_rt')!;
    }

    clock.advance(6 * DAY + 1000);
    await refreshWith(refresh).expect(401);
  });

  it('refuses an unknown token and a missing cookie', async () => {
    await refreshWith('x'.repeat(43)).expect(401);
    await request(app).post('/api/v1/auth/refresh').set('Origin', TRUSTED_ORIGIN).expect(401);
  });

  it('refuses to refresh for a deactivated user', async () => {
    const { refresh, user } = await loginTokens();
    user.isActive = false;
    await user.save();

    await refreshWith(refresh).expect(401);
  });
});

describe('POST /auth/logout', () => {
  it('clears both cookies and revokes the session', async () => {
    const { access, refresh } = await loginTokens();

    const response = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', TRUSTED_ORIGIN)
      .set('Cookie', [`cb_at=${access}`, `cb_rt=${refresh}`])
      .expect(204);

    expect(findSetCookie(response, 'cb_at')).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect(findSetCookie(response, 'cb_rt')).toMatch(/Expires=Thu, 01 Jan 1970/);
    await refreshWith(refresh).expect(401);
  });

  it('succeeds without a session', async () => {
    await request(app).post('/api/v1/auth/logout').set('Origin', TRUSTED_ORIGIN).expect(204);
  });
});

describe('GET /auth/me', () => {
  it('returns the signed-in user and nothing private', async () => {
    const { access, user } = await loginTokens();

    const response = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `cb_at=${access}`)
      .expect(200);

    const { data } = response.body as { data: { user: unknown } };
    expect(userSchema.strict().parse(data.user).id).toBe(user.id);
    expect(response.text).not.toMatch(/passwordHash|sessionVersion|failedLogins/);
  });
});

describe('choosing a language', () => {
  it('saves it on the account and records the change', async () => {
    const user = await createUser({ role: 'client' });
    const agent = await signIn(app, user);

    const response = await agent.patch('/api/v1/auth/me/language').send({ language: 'ur' });

    expect(response.status).toBe(200);
    expect(
      userSchema.parse((response.body as { data: { user: unknown } }).data.user),
    ).toMatchObject({
      language: 'ur',
    });
    expect((await UserModel.findById(user.id).lean())?.language).toBe('ur');
    expect(await AuditLogModel.countDocuments({ action: 'user.update' })).toBe(1);
  });

  it('refuses a language the app does not have', async () => {
    const agent = await signIn(app, await createUser({ role: 'client' }));

    await agent.patch('/api/v1/auth/me/language').send({ language: 'fr' }).expect(400);
  });
});
