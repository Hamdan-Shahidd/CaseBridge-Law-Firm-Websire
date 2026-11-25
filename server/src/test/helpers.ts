import type { Express } from 'express';
import { pino } from 'pino';
import { createApp } from '../app.js';
import { loadEnv } from '../config/env.js';

export const silentLogger = pino({ level: 'silent' });

export function createTestApp(
  options: { env?: Record<string, string>; databaseUp?: boolean } = {},
): Express {
  const env = loadEnv({
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://localhost:27017/casebridge-test',
    CORS_ORIGINS: 'http://localhost:5173',
    ...options.env,
  });
  return createApp({ env, logger: silentLogger, isDatabaseUp: () => options.databaseUp ?? true });
}
