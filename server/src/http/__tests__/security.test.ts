/**
 * The security review (docs/security.md): attacks tried against the real app. Each test is one attempt
 * that must fail, so a change that reopens a hole fails here.
 */
import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { data, errorCode } from '../../test/booking.js';
import { EXE, PDF, seedCase, upload } from '../../test/cases.js';
import { useTestDatabase } from '../../test/db.js';
import {
  browser,
  createTestContext,
  createUser,
  signIn,
  TEST_PASSWORD,
} from '../../test/helpers.js';
import { CaseDocumentModel } from '../../modules/documents/model.js';
import { EnquiryModel } from '../../modules/enquiries/model.js';

useTestDatabase();

const { app, env } = createTestContext({
  env: { LOGIN_RATE_LIMIT_MAX: '1000', RATE_LIMIT_MAX: '5000' },
});

/** Nothing a caller sees may show how the server is built. */
const leaks = (body: unknown) =>
  /stack|at \w+ \(|node_modules|mongo|Cast|E11000|\/src\//i.test(JSON.stringify(body));

describe('injection', () => {
  it('refuses operators in place of a login', async () => {
    const user = await createUser({ role: 'admin' });
    for (const body of [
      { email: { $ne: null }, password: { $ne: null } },
      { email: user.email, password: { $gt: '' } },
      { email: { $regex: '.*' }, password: TEST_PASSWORD },
    ]) {
      const response = await browser(app).post('/api/v1/auth/login').send(body);
      expect(response.status).toBe(400);
      expect(response.headers['set-cookie']).toBeUndefined();
    }
  });

  it('treats brackets in a query as text, never as an operator', async () => {
    const { lawyer } = await seedCase();
    await seedCase();
    const agent = await signIn(app, lawyer);

    for (const query of ['status[$ne]=x', 'q[$regex]=.*', 'lawyerId[$ne]=x', 'q=.*']) {
      const response = await agent.get(`/api/v1/cases?${query}`);
      expect(response.status, query).toBeLessThan(500);
      if (response.status === 200) {
        expect(data<{ total: number }>(response).total, query).toBeLessThanOrEqual(1);
      }
    }
  });

  it('ignores __proto__ and unknown fields in a body', async () => {
    const { id, lawyer } = await seedCase();
    const agent = await signIn(app, lawyer);

    const response = await agent
      .patch(`/api/v1/cases/${id}`)
      .set('Content-Type', 'application/json')
      .send('{"judge":"J","__proto__":{"isAdmin":true},"lawyerIds":[],"isActive":false}');

    expect(response.status).toBe(200);
    expect(({} as Record<string, unknown>).isAdmin).toBeUndefined();
    expect(data<{ case: { isActive: boolean; lawyers: unknown[] } }>(response).case).toMatchObject({
      isActive: true,
      lawyers: [expect.anything()],
    });
  });
});

describe('sessions and cookies', () => {
  const token = (secret: string, options: jwt.SignOptions, userId: string) =>
    jwt.sign({ sv: 0 }, secret, { subject: userId, expiresIn: 600, ...options });

  it('refuses forged, unsigned and foreign tokens', async () => {
    const admin = await createUser({ role: 'admin' });
    const id = admin.id;
    const fine = { issuer: 'casebridge-api', audience: 'casebridge' };
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(
      JSON.stringify({ sub: id, sv: 0, iss: 'casebridge-api', aud: 'casebridge' }),
    ).toString('base64url')}.`;

    for (const forged of [
      token('a-different-secret-that-is-long-enough-for-hs256', fine, id),
      token(env.JWT_ACCESS_SECRET, { ...fine, audience: 'someone-else' }, id),
      token(env.JWT_ACCESS_SECRET, { issuer: 'someone-else', audience: 'casebridge' }, id),
      none,
    ]) {
      const response = await request(app)
        .get('/api/v1/admin/users')
        .set('Cookie', `cb_at=${forged}`);
      expect(response.status).toBe(401);
    }
    // The real secret does work, so the refusals above are about the forgeries.
    const genuine = token(env.JWT_ACCESS_SECRET, fine, id);
    await request(app).get('/api/v1/admin/users').set('Cookie', `cb_at=${genuine}`).expect(200);
  });

  it('refuses a change sent from another site, even with a session', async () => {
    const { id, lawyer } = await seedCase();
    const agent = await signIn(app, lawyer);

    for (const origin of ['https://evil.example', 'null', '']) {
      const response = await agent
        .patch(`/api/v1/cases/${id}`)
        .set('Origin', origin)
        .send({ judge: 'Changed' });
      expect(response.status, origin).toBe(403);
    }
  });

  it('gives cookies that scripts and other sites cannot use', async () => {
    const user = await createUser({ role: 'client' });
    const response = await browser(app)
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: TEST_PASSWORD })
      .expect(200);

    const cookies = [response.headers['set-cookie'] ?? []].flat();
    expect(cookies.find((c) => c.startsWith('cb_at='))).toMatch(/HttpOnly.*SameSite=Lax/);
    expect(cookies.find((c) => c.startsWith('cb_rt='))).toMatch(
      /Path=\/api\/v1\/auth.*HttpOnly.*SameSite=Strict/,
    );
    expect(JSON.stringify(response.body)).not.toMatch(/token/i);
  });
});

describe('errors', () => {
  it('never show how the server is built', async () => {
    const { lawyer } = await seedCase();
    const agent = await signIn(app, lawyer);
    const attempts = [
      agent.get('/api/v1/cases/not-an-id'),
      agent.get('/api/v1/cases/%E0%A4%A'),
      agent.get('/api/v1/cases/000000000000000000000000'),
      agent
        .post('/api/v1/cases/000000000000000000000000/notes')
        .set('Content-Type', 'application/json')
        .send('{"body":'),
      agent
        .post('/api/v1/cases/000000000000000000000000/notes')
        .send({ body: 'x'.repeat(200_000) }),
      agent
        .post('/api/v1/cases/000000000000000000000000/documents')
        .set('Content-Type', 'multipart/form-data; boundary=x')
        .send('--x\r\nbroken'),
      agent.get('/api/v1/nothing-here'),
      request(app).get('/files?token=abc.def'),
    ];
    for (const [index, attempt] of attempts.entries()) {
      const response = await attempt;
      expect(response.status, `attempt ${index}`).toBeGreaterThanOrEqual(400);
      expect(response.status, `attempt ${index}`).toBeLessThan(500);
      expect(leaks(response.body), JSON.stringify(response.body)).toBe(false);
      expect(response.headers['x-powered-by']).toBeUndefined();
    }
  });
});

describe('file uploads', () => {
  it('refuses disguised, oversized and extra files', async () => {
    const { id, lawyer } = await seedCase();
    const agent = await signIn(app, lawyer);
    const path = `/api/v1/cases/${id}/documents`;
    const html = Buffer.from('<html><script>alert(1)</script></html>');
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>');

    for (const [file, name] of [
      [EXE, 'scan.pdf'],
      [html, 'page.pdf'],
      [svg, 'logo.png'],
      [PDF, 'scan.exe'],
      [PDF, 'scan.html'],
    ] as const) {
      expect(errorCode(await upload(agent, path, { file, name }).expect(400))).toBe(
        'FILE_TYPE_NOT_ALLOWED',
      );
    }
    const large = Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]);
    await upload(agent, path, { file: large, name: 'big.pdf' }).expect(413);
    await agent
      .post(path)
      .field('folder', 'evidence')
      .attach('file', PDF, 'one.pdf')
      .attach('file', PDF, 'two.pdf')
      .expect(400);
    expect(await CaseDocumentModel.countDocuments()).toBe(0);
  });

  it('serves a stored file only as a download, never as a page', async () => {
    const { id, lawyer } = await seedCase();
    const agent = await signIn(app, lawyer);
    await upload(agent, `/api/v1/cases/${id}/documents`, { name: 'a"b\r\nX-Evil: 1.pdf' }).expect(
      201,
    );
    const document = await CaseDocumentModel.findOne().lean();
    const link = await agent.post(`/api/v1/documents/${String(document?._id)}/download-link`);
    const { pathname, search } = new URL(data<{ url: string }>(link).url);

    const response = await request(app).get(`${pathname}${search}`).expect(200);

    expect(response.headers['content-disposition']).toMatch(/^attachment;/);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-evil']).toBeUndefined();
    await request(app)
      .get(`${pathname}${search.slice(0, -2)}xx`)
      .expect(403);
  });
});

describe('access between lawyers', () => {
  /** A case opened through intake, assigned to `owner`. */
  async function openedThroughIntake(owner: Awaited<ReturnType<typeof createUser>>) {
    const staff = await signIn(app, await createUser({ role: 'staff' }));
    const decider = await signIn(app, owner);
    const enquiry = await EnquiryModel.create({
      type: 'family',
      name: 'Private Person',
      email: 'private.person@example.test',
      message: 'A made-up question.',
    });
    const created = await staff
      .post('/api/v1/intakes')
      .send({
        source: { type: 'enquiry', id: enquiry.id },
        client: { name: 'Private Person', aliases: [], email: 'private.person@example.test' },
        opposingParties: [],
        caseType: 'family',
        facts: 'CONFIDENTIAL-FACTS of a family matter.',
      })
      .expect(201);
    const { id } = data<{ intake: { id: string } }>(created).intake;
    const checked = await staff.post(`/api/v1/intakes/${id}/conflict-check`).expect(200);
    const { conflictCheckedAt } = data<{ intake: { conflictCheckedAt: string } }>(checked).intake;
    await decider
      .patch(`/api/v1/intakes/${id}/decision`)
      .send({ decision: 'no_conflict', note: '', checkedAt: conflictCheckedAt })
      .expect(200);
    return { id, staff };
  }

  it("keeps an opened case's intake, and its facts, from Lawyers not on the case", async () => {
    const owner = await createUser({ role: 'lawyer' });
    const other = await signIn(app, await createUser({ role: 'lawyer' }));
    const { id, staff } = await openedThroughIntake(owner);
    // Before the case is opened, any Lawyer may help with the intake.
    await other.get(`/api/v1/intakes/${id}`).expect(200);

    await staff
      .post(`/api/v1/intakes/${id}/open-case`)
      .send({ title: 'Family matter', lawyerIds: [owner.id] })
      .expect(201);

    const refused = await other.get(`/api/v1/intakes/${id}`).expect(403);
    expect(JSON.stringify(refused.body)).not.toContain('CONFIDENTIAL-FACTS');
    const listed = await other.get('/api/v1/intakes').expect(200);
    expect(JSON.stringify(listed.body)).not.toContain(id);
    await (await signIn(app, owner)).get(`/api/v1/intakes/${id}`).expect(200);
    await staff.get(`/api/v1/intakes/${id}`).expect(200);
  });
});

describe('secrets', () => {
  it('refuses to start with the example signing key', () => {
    expect(() =>
      createTestContext({
        env: { JWT_ACCESS_SECRET: 'change-me-to-a-long-random-value-before-deploying' },
      }),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });
});
