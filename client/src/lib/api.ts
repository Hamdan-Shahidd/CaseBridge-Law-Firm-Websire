import { apiErrorSchema, AUTH_ERRORS } from '@casebridge/shared';
import { z } from 'zod';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: { path: string; message: string }[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const successSchema = z.object({ data: z.unknown() });

function send(method: Method, path: string, body?: unknown): Promise<Response> {
  return fetch(`${API_URL}${path}`, {
    method,
    // Sends the session cookies, which the page's JavaScript cannot read.
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function toApiError(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => undefined);
  const parsed = apiErrorSchema.safeParse(body);
  return new ApiError(
    response.status,
    parsed.data?.error.code ?? 'UNKNOWN',
    parsed.data?.error.message ?? 'The request failed',
    parsed.data?.error.details,
  );
}

const sessionExpiredListeners = new Set<() => void>();

/** Called when the session cannot be renewed, so the app can show the sign-in page. */
export function onSessionExpired(listener: () => void): () => void {
  sessionExpiredListeners.add(listener);
  return () => sessionExpiredListeners.delete(listener);
}

let refreshing: Promise<boolean> | null = null;

/**
 * Renews the session once, however many requests asked at the same moment. Another tab renewing
 * at the same time (REFRESH_RACE) counts as success: the browser already has the new cookies.
 */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    const response = await send('POST', '/api/v1/auth/refresh');
    if (response.ok) return true;
    const error = await toApiError(response);
    return error.code === AUTH_ERRORS.refreshRace;
  })()
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/**
 * Calls the API, unwraps `{ data }` and checks it against the schema. An expired access token is
 * renewed once and the request retried.
 */
export async function apiRequest<T>(
  method: Method,
  path: string,
  options: { body?: unknown; schema?: z.ZodType<T> } = {},
): Promise<T> {
  let response = await send(method, path, options.body);

  if (response.status === 401) {
    const error = await toApiError(response.clone());
    if (error.code === AUTH_ERRORS.tokenExpired) {
      if (await refreshSession()) {
        response = await send(method, path, options.body);
      } else {
        sessionExpiredListeners.forEach((listener) => listener());
        throw error;
      }
    }
  }

  if (!response.ok) throw await toApiError(response);
  if (!options.schema || response.status === 204) return undefined as T;

  const body: unknown = await response.json();
  return options.schema.parse(successSchema.parse(body).data);
}

export function apiGet<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  return apiRequest('GET', path, { schema });
}

export function apiPost<T = void>(path: string, body?: unknown, schema?: z.ZodType<T>): Promise<T> {
  return apiRequest('POST', path, { body: body ?? {}, schema });
}

export function apiPatch<T>(path: string, body: unknown, schema: z.ZodType<T>): Promise<T> {
  return apiRequest('PATCH', path, { body, schema });
}
