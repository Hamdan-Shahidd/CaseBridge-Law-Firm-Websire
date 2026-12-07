/**
 * Where the end-to-end run lives: its own ports and database, so it never touches a developer's
 * running app or data. Secrets are made afresh for each run and never written down.
 */
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Made once by the first process; the test workers and the servers inherit them.
process.env.E2E_PASSWORD ??= `e2e-${randomBytes(12).toString('base64url')}`;
process.env.E2E_SECRET ??= randomBytes(48).toString('base64url');
process.env.E2E_AI_TOKEN ??= randomBytes(48).toString('base64url');
process.env.E2E_INTERNAL_TOKEN ??= randomBytes(48).toString('base64url');

export const PASSWORD = process.env.E2E_PASSWORD;
export const API_URL = 'http://localhost:4100';
export const WEB_URL = 'http://localhost:5174';
export const MAIL_URL = 'http://127.0.0.1:8025';
export const AI_URL = 'http://127.0.0.1:8100';

/** The accounts the seed makes. All made up. */
export const ACCOUNTS = {
  admin: { email: 'admin@e2e.example.test', name: 'Test Admin' },
  staff: { email: 'staff@e2e.example.test', name: 'Test Clerk' },
  /** One of the sample lawyers, who has working hours and a public profile. */
  lawyer: { email: 'sample.ayesha@example.test', name: 'Ayesha Sample' },
} as const;

/** The API's whole environment: it reads no .env file in this run. */
export const SERVER_ENV: Record<string, string> = {
  NODE_ENV: 'test',
  PORT: '4100',
  LOG_LEVEL: 'warn',
  // The name must end in _e2e: the seed drops this database and refuses any other.
  MONGODB_URI: 'mongodb://127.0.0.1:27017/casebridge_playwright_e2e?directConnection=true',
  CORS_ORIGINS: WEB_URL,
  APP_URL: WEB_URL,
  API_PUBLIC_URL: API_URL,
  JWT_ACCESS_SECRET: process.env.E2E_SECRET,
  BCRYPT_ROUNDS: '4',
  SMTP_HOST: '127.0.0.1',
  SMTP_PORT: '1025',
  STORAGE_DRIVER: 'local',
  STORAGE_DIR: path.join(tmpdir(), 'casebridge-e2e-storage'),
  JOBS_ENABLED: 'false',
  // Every request in the run comes from one address.
  RATE_LIMIT_MAX: '10000',
  LOGIN_RATE_LIMIT_MAX: '500',
  BOOKING_RATE_LIMIT_MAX: '500',
  ENQUIRY_RATE_LIMIT_MAX: '500',
  CHAT_RATE_LIMIT_MAX: '500',
  AI_SERVICE_URL: AI_URL,
  AI_SERVICE_TOKEN: process.env.E2E_AI_TOKEN,
  INTERNAL_API_TOKEN: process.env.E2E_INTERNAL_TOKEN,
};

/** The AI service with its rule-based demo bot: no model and no key. */
export const AI_ENV: Record<string, string> = {
  APP_ENV: 'test',
  LLM_PROVIDER: 'fake',
  GEMINI_API_KEY: '',
  AI_SERVICE_TOKEN: process.env.E2E_AI_TOKEN,
  INTERNAL_API_TOKEN: process.env.E2E_INTERNAL_TOKEN,
  EXPRESS_INTERNAL_URL: API_URL,
};
