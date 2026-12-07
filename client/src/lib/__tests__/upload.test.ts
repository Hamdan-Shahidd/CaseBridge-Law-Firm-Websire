import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { server } from '@/test/server';
import { apiUpload, NETWORK_ERROR, UPLOAD_STALL_MS } from '../api';

const schema = z.object({ ok: z.boolean() });
const url = '*/api/v1/upload';
const send = (options = {}) => apiUpload('/api/v1/upload', new FormData(), schema, options);
/** An answer that never comes. */
const silent = () => http.post(url, () => new Promise<never>(() => {}));

afterEach(() => {
  vi.useRealTimers();
});

describe('apiUpload', () => {
  it('unwraps the answer', async () => {
    server.use(http.post(url, () => HttpResponse.json({ data: { ok: true } }, { status: 201 })));

    await expect(send()).resolves.toEqual({ ok: true });
  });

  it('reports the API’s own errors', async () => {
    server.use(
      http.post(url, () =>
        HttpResponse.json({ error: { code: 'FILE_TOO_LARGE', message: 'No.' } }, { status: 413 }),
      ),
    );

    await expect(send()).rejects.toMatchObject({ status: 413, code: 'FILE_TOO_LARGE' });
  });

  it('renews an expired session once and sends again', async () => {
    let attempts = 0;
    server.use(
      http.post(url, () => {
        attempts += 1;
        return attempts === 1
          ? HttpResponse.json(
              { error: { code: 'TOKEN_EXPIRED', message: 'Expired.' } },
              { status: 401 },
            )
          : HttpResponse.json({ data: { ok: true } });
      }),
      http.post('*/api/v1/auth/refresh', () => HttpResponse.json({ data: {} })),
    );

    await expect(send()).resolves.toEqual({ ok: true });
    expect(attempts).toBe(2);
  });

  it('can be cancelled', async () => {
    server.use(silent());
    const controller = new AbortController();
    const sending = send({ signal: controller.signal });

    controller.abort();

    await expect(sending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('gives up when nothing moves for a minute', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    server.use(silent());
    const sending = expect(send()).rejects.toMatchObject({ code: NETWORK_ERROR });

    await vi.advanceTimersByTimeAsync(UPLOAD_STALL_MS);

    await sending;
  });
});
