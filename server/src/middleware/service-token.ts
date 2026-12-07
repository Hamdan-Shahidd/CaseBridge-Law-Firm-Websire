/**
 * Guards server-to-server routes (`/internal/*`). They take no session and no browser Origin, only
 * a shared secret. An unset secret means the routes do not exist.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { AppError } from './errors.js';

const digest = (value: string) => createHash('sha256').update(value).digest();

export function requireServiceToken(secret: string | undefined): RequestHandler {
  return (req, _res, next) => {
    if (!secret) throw new AppError(404, 'NOT_FOUND', 'Not found.');
    const [scheme, given = ''] = (req.get('authorization') ?? '').split(' ');
    // Comparing digests takes the same time however much of the secret is right.
    if (scheme?.toLowerCase() !== 'bearer' || !timingSafeEqual(digest(given), digest(secret))) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Not allowed.');
    }
    next();
  };
}
