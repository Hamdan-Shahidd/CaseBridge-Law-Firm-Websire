import { http, HttpResponse } from 'msw/http';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { server } from '@/test/server';
import { ApiError, apiGet, onSessionExpired } from '../api';

const expired = () =>
  HttpResponse.json(
    { error: { code: 'TOKEN_EXPIRED', message: 'Your session has expired.' } },
    { status: 401 },
  );

const schema = z.object({ value: z.number() });

/** A protected endpoint that says "expired" until the session has been refreshed. */
function protectedEndpoint() {
  const state = { refreshed: false, refreshCalls: 0 };
  server.use(
    http.get('*/api/v1/things/:id', ({ params }) =>
      state.refreshed ? HttpResponse.json({ data: { value: Number(params.id) } }) : expired(),
    ),
    http.post('*/api/v1/auth/refresh', () => {
      state.refreshCalls += 1;
      state.refreshed = true;
      return HttpResponse.json({ data: { user: {} } });
    }),
  );
  return state;
}

describe('expired sessions', () => {
  it('refreshes once for several waiting requests, then retries each', async () => {
    const state = protectedEndpoint();

    const results = await Promise.all(
      [1, 2, 3].map((id) => apiGet(`/api/v1/things/${id}`, schema)),
    );

    expect(results).toEqual([{ value: 1 }, { value: 2 }, { value: 3 }]);
    expect(state.refreshCalls).toBe(1);
  });

  it('treats another tab refreshing at the same moment as success', async () => {
    let refreshed = false;
    server.use(
      http.get('*/api/v1/things/:id', () =>
        refreshed ? HttpResponse.json({ data: { value: 7 } }) : expired(),
      ),
      http.post('*/api/v1/auth/refresh', () => {
        refreshed = true;
        return HttpResponse.json(
          { error: { code: 'REFRESH_RACE', message: 'The session was just refreshed.' } },
          { status: 401 },
        );
      }),
    );

    await expect(apiGet('/api/v1/things/7', schema)).resolves.toEqual({ value: 7 });
  });

  it('reports the session as over when the refresh fails', async () => {
    server.use(
      http.get('*/api/v1/things/:id', expired),
      http.post('*/api/v1/auth/refresh', () =>
        HttpResponse.json(
          { error: { code: 'UNAUTHENTICATED', message: 'Please sign in again.' } },
          { status: 401 },
        ),
      ),
    );
    const listener = vi.fn();
    const stop = onSessionExpired(listener);

    const request = apiGet('/api/v1/things/1', schema);

    await expect(request).rejects.toBeInstanceOf(ApiError);
    await expect(request).rejects.toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
    expect(listener).toHaveBeenCalledOnce();
    stop();
  });
});
