import { apiErrorSchema, healthSchema } from '@casebridge/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createTestApp } from '../../../test/helpers.js';

describe('GET /health', () => {
  it('returns 200 and the service status when the database is up', async () => {
    const response = await request(createTestApp()).get('/health');

    expect(response.status).toBe(200);
    const { data } = response.body as { data: unknown };
    expect(healthSchema.parse(data)).toMatchObject({ service: 'api', database: 'up' });
  });

  it('returns 503 when the database is down', async () => {
    const response = await request(createTestApp({ databaseUp: false })).get('/health');

    expect(response.status).toBe(503);
    expect(apiErrorSchema.parse(response.body).error.code).toBe('DATABASE_UNAVAILABLE');
  });
});
