import type { Role } from '@casebridge/shared';
import type { Express } from 'express';
import { pino, type Logger } from 'pino';
import request, { type Response } from 'supertest';
import { vi } from 'vitest';
import { createApp } from '../app.js';
import { loadEnv, type Env } from '../config/env.js';
import { hashPassword } from '../modules/auth/passwords.js';
import { createNotifier, type Notifier } from '../modules/notify/notifier.js';
import { UserModel, type UserDocument } from '../modules/users/model.js';
import type { RouteDefinition } from '../http/routes.js';
import { getApiRoutes } from '../http/routes.js';
import type { AiClient } from '../modules/ai/client.js';
import type { Gateway } from '../modules/payments/safepay.js';
import type { WahaClient } from '../modules/whatsapp/waha.js';
import { INTERNAL_TOKEN } from './ai.js';
import { createFakeMailer, type FakeMailer } from './fake-mailer.js';
import { TEST_STORAGE_DIR } from './storage-dir.js';

export const silentLogger = pino({ level: 'silent' });

export const TRUSTED_ORIGIN = 'http://localhost:5173';

export const TEST_PASSWORD = 'correct horse battery';

const TEST_ENV = {
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://localhost:27017/casebridge-test',
  CORS_ORIGINS: TRUSTED_ORIGIN,
  APP_URL: TRUSTED_ORIGIN,
  JWT_ACCESS_SECRET: 'test-only-secret-that-is-long-enough-for-hs256',
  BCRYPT_ROUNDS: '4',
  EMAIL_WORKER_ENABLED: 'false',
  STORAGE_DIR: TEST_STORAGE_DIR,
  INTERNAL_API_TOKEN: INTERNAL_TOKEN,
};

export interface TestContext {
  app: Express;
  env: Env;
  mailer: FakeMailer;
  notifier: Notifier;
  routes: readonly RouteDefinition[];
}

export function createTestContext(
  options: {
    env?: Record<string, string>;
    databaseUp?: boolean;
    logger?: Logger;
    ai?: AiClient;
    gateway?: Gateway;
    waha?: WahaClient;
  } = {},
): TestContext {
  const env = loadEnv({ ...TEST_ENV, ...options.env });
  const logger = options.logger ?? silentLogger;
  const mailer = createFakeMailer();
  const notifier = createNotifier({ env, logger, mailer });
  const app = createApp({
    env,
    logger,
    notifier,
    isDatabaseUp: () => options.databaseUp ?? true,
    ...(options.ai && { ai: options.ai }),
    ...(options.gateway && { gateway: options.gateway }),
    ...(options.waha && { waha: options.waha }),
  });
  return { app, env, mailer, notifier, routes: getApiRoutes(app) };
}

export function createTestApp(
  options: { env?: Record<string, string>; databaseUp?: boolean } = {},
): Express {
  return createTestContext(options).app;
}

export type TestAgent = ReturnType<typeof request.agent>;

/** A browser-like client: keeps cookies and sends the trusted Origin header. */
export function browser(app: Express): TestAgent {
  return request.agent(app).set('Origin', TRUSTED_ORIGIN);
}

let userCount = 0;

export async function createUser(
  overrides: {
    role?: Role;
    email?: string;
    name?: string;
    password?: string | null;
    isActive?: boolean;
  } = {},
): Promise<UserDocument> {
  userCount += 1;
  const password = overrides.password === undefined ? TEST_PASSWORD : overrides.password;
  return UserModel.create({
    name: overrides.name ?? `Test User ${userCount}`,
    email: overrides.email ?? `user${userCount}@example.test`,
    role: overrides.role ?? 'staff',
    isActive: overrides.isActive ?? true,
    passwordHash: password === null ? null : await hashPassword(password, 4),
  });
}

/** Signs in through the real login route and returns the logged-in browser. */
export async function signIn(
  app: Express,
  user: UserDocument,
  password = TEST_PASSWORD,
): Promise<TestAgent> {
  const agent = browser(app);
  await agent.post('/api/v1/auth/login').send({ email: user.email, password }).expect(200);
  return agent;
}

export async function signInAs(
  app: Express,
  role: Role,
): Promise<{ agent: TestAgent; user: UserDocument }> {
  const user = await createUser({ role });
  return { agent: await signIn(app, user), user };
}

/** The value of a cookie set by a response, or undefined. */
export function cookieFrom(response: Response, name: string): string | undefined {
  return findSetCookie(response, name)
    ?.split(';')[0]
    ?.slice(name.length + 1);
}

/** The full Set-Cookie header line for a cookie, attributes included. */
export function findSetCookie(response: Response, name: string): string | undefined {
  const header = response.headers['set-cookie'] as string[] | string | undefined;
  const lines = Array.isArray(header) ? header : header ? [header] : [];
  return lines.find((line) => line.startsWith(`${name}=`));
}

/** Freezes `Date` (only) so tests can move the clock; timers keep running normally. */
export function useFakeClock(): { advance: (ms: number) => void } {
  vi.useFakeTimers({ toFake: ['Date'] });
  return {
    advance(ms) {
      vi.setSystemTime(Date.now() + ms);
    },
  };
}

export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;
