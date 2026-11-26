import { apiErrorSchema } from '@casebridge/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createTestApp, TRUSTED_ORIGIN } from '../test/helpers.js';

const errorCode = (body: unknown) => apiErrorSchema.parse(body).error.code;

describe('security headers', () => {
  it('sets helmet headers and hides the framework', async () => {
    const response = await request(createTestApp()).get('/health');

    expect(response.headers['content-security-policy']).toBeDefined();
    expect(response.headers['strict-transport-security']).toBeDefined();
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });
});

describe('CORS allowlist', () => {
  it('allows a listed origin, with credentials', async () => {
    const response = await request(createTestApp())
      .get('/health')
      .set('Origin', 'http://localhost:5173');

    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(response.headers['access-control-allow-credentials']).toBe('true');
  });

  it('does not allow any other origin', async () => {
    const response = await request(createTestApp())
      .options('/api/v1/anything')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'POST');

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('rate limiting', () => {
  it('returns 429 on /api after the limit', async () => {
    const app = createTestApp({ env: { RATE_LIMIT_MAX: '2' } });

    await request(app).get('/api/v1/anything').expect(404);
    await request(app).get('/api/v1/anything').expect(404);
    const blocked = await request(app).get('/api/v1/anything').expect(429);

    expect(errorCode(blocked.body)).toBe('RATE_LIMITED');
  });

  it('never limits /health', async () => {
    const app = createTestApp({ env: { RATE_LIMIT_MAX: '1' } });

    await request(app).get('/health').expect(200);
    await request(app).get('/health').expect(200);
  });
});

describe('error responses', () => {
  it('uses the error shape for unknown routes', async () => {
    const response = await request(createTestApp()).get('/nope').expect(404);

    expect(errorCode(response.body)).toBe('NOT_FOUND');
  });

  it('rejects malformed JSON with 400', async () => {
    const response = await request(createTestApp())
      .post('/api/v1/anything')
      .set('Origin', TRUSTED_ORIGIN)
      .set('Content-Type', 'application/json')
      .send('{"broken":')
      .expect(400);

    expect(errorCode(response.body)).toBe('INVALID_JSON');
  });

  it('rejects an oversized body with 413', async () => {
    const response = await request(createTestApp())
      .post('/api/v1/anything')
      .set('Origin', TRUSTED_ORIGIN)
      .send({ text: 'a'.repeat(200_000) })
      .expect(413);

    expect(errorCode(response.body)).toBe('PAYLOAD_TOO_LARGE');
  });
});
