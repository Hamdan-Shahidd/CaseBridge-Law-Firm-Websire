/**
 * The seed uses the real API, in this process, so every rule the app has is applied to the data: who
 * may do what, the timeline, case numbers and the audit log. Email goes nowhere.
 */
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { pino } from 'pino';
import { createApp } from '../../app.js';
import type { Env } from '../../config/env.js';
import { createNotifier, type Notifier } from '../../modules/notify/notifier.js';

export interface Session {
  get<T = unknown>(path: string): Promise<T>;
  post<T = unknown>(path: string, body?: unknown): Promise<T>;
  patch<T = unknown>(path: string, body?: unknown): Promise<T>;
  put<T = unknown>(path: string, body?: unknown): Promise<T>;
}

export interface DemoApp {
  /** Someone not signed in, such as a visitor. */
  visitor: Session;
  signIn(email: string, password: string): Promise<Session>;
  notifier: Notifier;
  close(): Promise<void>;
}

export async function startApp(env: Env): Promise<DemoApp> {
  const logger = pino({ level: 'silent' });
  // Emails are stored as sent in the delivery log, but not delivered anywhere.
  const notifier = createNotifier({ env, logger, mailer: { send: () => Promise.resolve() } });
  const server = await new Promise<Server>((resolve) => {
    const started = createApp({ env, logger, notifier, isDatabaseUp: () => true }).listen(0, () =>
      resolve(started),
    );
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const origin = env.CORS_ORIGINS[0] as string;

  function session(cookie: string): Session {
    async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: {
          Origin: origin,
          ...(cookie && { Cookie: cookie }),
          ...(!(body instanceof FormData) &&
            body !== undefined && { 'Content-Type': 'application/json' }),
        },
        ...(body !== undefined && { body: body instanceof FormData ? body : JSON.stringify(body) }),
      });
      const text = await response.text();
      if (!response.ok)
        throw new Error(`${method} ${path} gave ${response.status}: ${text.slice(0, 300)}`);
      return (JSON.parse(text) as { data: T }).data;
    }
    return {
      get: (path) => send('GET', path),
      post: (path, body) => send('POST', path, body ?? {}),
      patch: (path, body) => send('PATCH', path, body),
      put: (path, body) => send('PUT', path, body),
    };
  }

  return {
    visitor: session(''),
    notifier,
    async signIn(email, password) {
      const response = await fetch(`${base}/api/v1/auth/login`, {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!response.ok) throw new Error(`Could not sign in as ${email}: ${response.status}`);
      return session(
        response.headers
          .getSetCookie()
          .map((cookie) => cookie.split(';')[0])
          .join('; '),
      );
    },
    async close() {
      await notifier.idle();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
