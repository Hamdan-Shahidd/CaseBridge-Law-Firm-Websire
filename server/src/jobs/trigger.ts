/**
 * Lets an outside scheduler run the due jobs, because a free host sleeps and its timers stop. It
 * is not part of the API: no session, no browser Origin, only a shared secret in a header.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import type { Logger } from 'pino';
import type { Env } from '../config/env.js';
import { send } from '../http/respond.js';
import { AppError } from '../middleware/errors.js';
import type { Notifier } from '../modules/notify/notifier.js';
import { runDueJobs } from './run-due-jobs.js';

const digest = (value: string) => createHash('sha256').update(value).digest();

export function createJobsTrigger(deps: {
  env: Env;
  notifier: Notifier;
  logger: Logger;
}): RequestHandler {
  return async (req, res) => {
    const secret = deps.env.JOBS_SECRET;
    if (!secret) throw new AppError(404, 'NOT_FOUND', 'Not found.');
    // Comparing digests takes the same time however much of the secret is right.
    if (!timingSafeEqual(digest(req.get('x-jobs-secret') ?? ''), digest(secret))) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Not allowed.');
    }
    send(res, await runDueJobs(deps));
  };
}
