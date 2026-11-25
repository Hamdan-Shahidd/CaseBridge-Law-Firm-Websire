import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { silentLogger } from '../../test/helpers.js';
import { errorHandler } from '../errors.js';
import { validate } from '../validate.js';

function appWithValidation(): Express {
  const app = express();
  app.use(pinoHttp({ logger: silentLogger }));
  app.use(express.json());
  app.post(
    '/items',
    validate({
      query: z.object({ page: z.coerce.number().int().positive().default(1) }),
      body: z.object({ name: z.string().min(1) }),
    }),
    (_req, res) => {
      res.json({ data: res.locals.validated as unknown });
    },
  );
  app.use(errorHandler);
  return app;
}

describe('validate', () => {
  it('passes parsed values on and drops unknown fields', async () => {
    const response = await request(appWithValidation())
      .post('/items?page=3')
      .send({ name: 'Deed', isAdmin: true })
      .expect(200);

    expect(response.body).toEqual({ data: { query: { page: 3 }, body: { name: 'Deed' } } });
  });

  it('reports every invalid field with 400', async () => {
    const response = await request(appWithValidation())
      .post('/items?page=0')
      .send({ name: { $ne: null } })
      .expect(400);

    expect(response.body).toMatchObject({
      error: {
        code: 'VALIDATION_ERROR',
        details: [{ path: 'query.page' }, { path: 'body.name' }],
      },
    });
  });
});
