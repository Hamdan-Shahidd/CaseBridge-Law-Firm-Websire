/**
 * WAHA's REST API (https://waha.devlike.pro), as of the WAHA version the project was built
 * against (2026.11.1, Core). Only endpoints in its OpenAPI document are used. The API key goes in
 * the X-Api-Key header and never leaves the server.
 */
import type { Env } from '../../config/env.js';

/** WAHA refused, failed, or could not be reached. `status` is null when there was no answer. */
export class WahaError extends Error {
  constructor(
    readonly status: number | null,
    message: string,
  ) {
    super(message);
    this.name = 'WahaError';
  }
}

export interface WahaSession {
  name: string;
  status: string;
  me: { id: string; pushName?: string } | null;
}

export interface WahaFile {
  mimetype: string;
  filename: string;
  /** Base64. */
  data: string;
}

export interface WahaSentMessage {
  /** Empty when WAHA's reply carried no usable id. */
  id: string;
  ack?: number;
}

export interface WahaClient {
  getSession(name: string): Promise<WahaSession | null>;
  createSession(name: string, config: object): Promise<void>;
  updateSession(name: string, config: object): Promise<void>;
  start(name: string): Promise<void>;
  restart(name: string): Promise<void>;
  stop(name: string): Promise<void>;
  logout(name: string): Promise<void>;
  qr(name: string): Promise<{ mimetype: string; data: string }>;
  checkNumber(session: string, digits: string): Promise<{ exists: boolean; chatId: string | null }>;
  sendText(session: string, chatId: string, text: string): Promise<WahaSentMessage>;
  sendImage(
    session: string,
    chatId: string,
    file: WahaFile,
    caption: string,
  ): Promise<WahaSentMessage>;
  sendFile(
    session: string,
    chatId: string,
    file: WahaFile,
    caption: string,
  ): Promise<WahaSentMessage>;
  /** A file WAHA stored for an incoming message. */
  download(wahaFile: string): Promise<{ bytes: Buffer; contentType: string }>;
}

const TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 60_000;

/** WAHA's own words for what went wrong, trimmed. They never include our key. */
function reasonOf(body: unknown, fallback: string): string {
  if (typeof body === 'object' && body !== null) {
    const { message, error } = body as { message?: unknown; error?: unknown };
    if (typeof message === 'string' && message) return message.slice(0, 300);
    if (typeof error === 'string' && error) return error.slice(0, 300);
  }
  return fallback;
}

/** WAHA's message id as a string: the id itself, or the `_serialized` form of an id object. */
export function messageIdOf(id: unknown): string {
  if (typeof id === 'string') return id.slice(0, 200);
  if (typeof id === 'object' && id !== null) {
    const { _serialized: serialized } = id as { _serialized?: unknown };
    if (typeof serialized === 'string') return serialized.slice(0, 200);
  }
  return '';
}

export function createWahaClient(env: Env): WahaClient | null {
  const { WAHA_URL: base, WAHA_API_KEY: key } = env;
  if (!base || !key) return null;

  async function call(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    options: {
      body?: object;
      query?: Record<string, string>;
      timeout?: number;
      raw?: boolean;
    } = {},
  ): Promise<Response> {
    const url = new URL(`${base}${path}`);
    for (const [name, value] of Object.entries(options.query ?? {})) {
      url.searchParams.set(name, value);
    }
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          'x-api-key': key as string,
          accept: 'application/json',
          ...(options.body && { 'content-type': 'application/json' }),
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: AbortSignal.timeout(options.timeout ?? TIMEOUT_MS),
        redirect: 'error',
      });
    } catch {
      throw new WahaError(null, 'WAHA could not be reached.');
    }
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => undefined);
      throw new WahaError(response.status, reasonOf(body, `WAHA answered ${response.status}.`));
    }
    return response;
  }

  const json = async <T>(response: Response) => (await response.json()) as T;

  /**
   * A send that WAHA answered with a success code has gone out, whatever the body looks like, so
   * an unreadable or unexpected body is never turned into a failure. The id is a string in WAHA's
   * documents; the engine's own object form is read too. Without one, the "message sent" event
   * links the message later.
   */
  const send = async (path: string, body: object, timeout?: number): Promise<WahaSentMessage> => {
    const response = await call('POST', path, { body, timeout });
    const reply = (await response.json().catch(() => null)) as {
      id?: unknown;
      ack?: unknown;
    } | null;
    return {
      id: messageIdOf(reply?.id),
      ...(typeof reply?.ack === 'number' && { ack: reply.ack }),
    };
  };

  return {
    async getSession(name) {
      try {
        return await json<WahaSession>(
          await call('GET', `/api/sessions/${encodeURIComponent(name)}`),
        );
      } catch (error) {
        if (error instanceof WahaError && error.status === 404) return null;
        throw error;
      }
    },
    async createSession(name, config) {
      await call('POST', '/api/sessions', { body: { name, start: true, config } });
    },
    async updateSession(name, config) {
      await call('PUT', `/api/sessions/${encodeURIComponent(name)}`, { body: { config } });
    },
    async start(name) {
      await call('POST', `/api/sessions/${encodeURIComponent(name)}/start`);
    },
    async restart(name) {
      await call('POST', `/api/sessions/${encodeURIComponent(name)}/restart`);
    },
    async stop(name) {
      await call('POST', `/api/sessions/${encodeURIComponent(name)}/stop`);
    },
    async logout(name) {
      await call('POST', `/api/sessions/${encodeURIComponent(name)}/logout`, { body: { name } });
    },
    async qr(name) {
      const response = await call('GET', `/api/${encodeURIComponent(name)}/auth/qr`, {
        query: { format: 'image' },
      });
      return json<{ mimetype: string; data: string }>(response);
    },
    async checkNumber(session, digits) {
      const result = await json<{ numberExists?: boolean; chatId?: string }>(
        await call('GET', '/api/contacts/check-exists', { query: { phone: digits, session } }),
      );
      return { exists: result.numberExists === true, chatId: result.chatId ?? null };
    },
    sendText: (session, chatId, text) => send('/api/sendText', { session, chatId, text }),
    sendImage: (session, chatId, file, caption) =>
      send(
        '/api/sendImage',
        { session, chatId, file, ...(caption && { caption }) },
        UPLOAD_TIMEOUT_MS,
      ),
    sendFile: (session, chatId, file, caption) =>
      send(
        '/api/sendFile',
        { session, chatId, file, ...(caption && { caption }) },
        UPLOAD_TIMEOUT_MS,
      ),
    async download(wahaFile) {
      const response = await call('GET', `/api/files/${encodeURIComponent(wahaFile)}`, {
        timeout: UPLOAD_TIMEOUT_MS,
      });
      return {
        bytes: Buffer.from(await response.arrayBuffer()),
        contentType: response.headers.get('content-type') ?? 'application/octet-stream',
      };
    },
  };
}
