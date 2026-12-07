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
  // A form with a file goes as it is: the browser sets its multipart Content-Type.
  const isForm = body instanceof FormData;
  return fetch(`${API_URL}${path}`, {
    method,
    // Sends the session cookies, which the page's JavaScript cannot read.
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(body !== undefined && !isForm && { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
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

export const NETWORK_ERROR = 'NETWORK_ERROR';
/** An upload with no movement for this long is given up, so it never sits at 0% for ever. */
export const UPLOAD_STALL_MS = 60_000;

export interface UploadOptions {
  /** How much of the form has left this device, from 0 to 1. */
  onProgress?: ((fraction: number) => void) | undefined;
  signal?: AbortSignal | undefined;
}

/** Sends a form with XMLHttpRequest, because fetch cannot say how much has been sent. */
function sendForm(path: string, form: FormData, options: UploadOptions): Promise<Response> {
  const { onProgress, signal } = options;
  return new Promise((resolve, reject) => {
    const cancelled = () => new DOMException('The upload was cancelled', 'AbortError');
    if (signal?.aborted) return reject(cancelled());
    const request = new XMLHttpRequest();
    request.open('POST', `${API_URL}${path}`);
    request.withCredentials = true;
    request.setRequestHeader('Accept', 'application/json');
    const lost = () => new ApiError(0, NETWORK_ERROR, 'The connection was lost');
    let stalled: ReturnType<typeof setTimeout>;
    const expectMovement = () => {
      clearTimeout(stalled);
      stalled = setTimeout(() => {
        reject(lost());
        request.abort();
      }, UPLOAD_STALL_MS);
    };
    request.upload.addEventListener('progress', (event) => {
      expectMovement();
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    });
    const stop = () => request.abort();
    signal?.addEventListener('abort', stop);
    request.addEventListener('loadend', () => {
      clearTimeout(stalled);
      signal?.removeEventListener('abort', stop);
    });
    request.addEventListener('load', () =>
      resolve(new Response(request.responseText || null, { status: request.status })),
    );
    request.addEventListener('error', () => reject(lost()));
    // After a stall the promise is already rejected, so this only reports the person's cancel.
    request.addEventListener('abort', () => reject(cancelled()));
    expectMovement();
    request.send(form);
  });
}

/**
 * Calls the API, unwraps `{ data }` and checks it against the schema. An expired access token is
 * renewed once and the request retried.
 */
export function apiRequest<T>(
  method: Method,
  path: string,
  options: { body?: unknown; schema?: z.ZodType<T> } = {},
): Promise<T> {
  return answer(() => send(method, path, options.body), options.schema);
}

/** Sends a form with files, reporting progress, with the same sessions and errors as above. */
export function apiUpload<T>(
  path: string,
  form: FormData,
  schema: z.ZodType<T>,
  options: UploadOptions = {},
): Promise<T> {
  return answer(() => sendForm(path, form, options), schema);
}

async function answer<T>(
  attempt: () => Promise<Response>,
  schema: z.ZodType<T> | undefined,
): Promise<T> {
  const response = await signedIn(attempt);
  if (!schema || response.status === 204) return undefined as T;

  const body: unknown = await response.json();
  return schema.parse(successSchema.parse(body).data);
}

/** A file the API builds on request, with the same sessions and errors as other calls. */
export async function apiBlob(path: string): Promise<Blob> {
  return (await signedIn(() => send('GET', path))).blob();
}

/** The successful response, renewing an expired session once. Throws `ApiError` otherwise. */
async function signedIn(attempt: () => Promise<Response>): Promise<Response> {
  let response = await attempt();

  if (response.status === 401) {
    const error = await toApiError(response.clone());
    if (error.code === AUTH_ERRORS.tokenExpired) {
      if (await refreshSession()) {
        response = await attempt();
      } else {
        sessionExpiredListeners.forEach((listener) => listener());
        throw error;
      }
    }
  }

  if (!response.ok) throw await toApiError(response);
  return response;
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

export function apiPut<T>(path: string, body: unknown, schema: z.ZodType<T>): Promise<T> {
  return apiRequest('PUT', path, { body, schema });
}
