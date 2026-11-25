import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { silentLogger } from '../../test/helpers.js';
import { errorHandler } from '../errors.js';

function appThatThrows(): Express {
  const app = express();
  app.use(pinoHttp({ logger: silentLogger }));
  app.get('/boom', () => Promise.reject(new Error('password=hunter2 at db.internal')));
  app.use(errorHandler);
  return app;
}

describe('errorHandler', () => {
  it('turns an unexpected async error into a generic 500 with no internals', async () => {
    const response = await request(appThatThrows()).get('/boom').expect(500);

    expect(response.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
    });
    expect(response.text).not.toContain('hunter2');
  });
});
