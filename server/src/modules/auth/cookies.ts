import type { CookieOptions, Response } from 'express';
import type { Env } from '../../config/env.js';

export const ACCESS_COOKIE = 'cb_at';
export const REFRESH_COOKIE = 'cb_rt';
/** The refresh token is only ever sent to the auth endpoints. */
const REFRESH_PATH = '/api/v1/auth';

function base(env: Env): CookieOptions {
  // Locally the site and API are plain http on localhost, so Secure would stop the cookies working.
  return { httpOnly: true, secure: env.NODE_ENV === 'production' };
}

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

export function setSessionCookies(res: Response, env: Env, tokens: SessionTokens): void {
  // Whole seconds, rounded up, so the cookie never ends before the session does.
  const maxAge =
    Math.max(0, Math.ceil((tokens.refreshExpiresAt.getTime() - Date.now()) / 1000)) * 1000;

  // The JWT inside expires after 15 minutes. The cookie lives as long as the session,
  // so the browser keeps sending the expired token and the API can answer TOKEN_EXPIRED, which
  // tells the client to refresh, instead of looking signed out.
  res.cookie(ACCESS_COOKIE, tokens.accessToken, {
    ...base(env),
    sameSite: 'lax',
    path: '/',
    maxAge,
  });
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, {
    ...base(env),
    sameSite: 'strict',
    path: REFRESH_PATH,
    maxAge,
  });
}

export function clearSessionCookies(res: Response, env: Env): void {
  res.clearCookie(ACCESS_COOKIE, { ...base(env), sameSite: 'lax', path: '/' });
  res.clearCookie(REFRESH_COOKIE, { ...base(env), sameSite: 'strict', path: REFRESH_PATH });
}

export function readCookie(cookies: unknown, name: string): string | undefined {
  if (typeof cookies !== 'object' || cookies === null) return undefined;
  const value = (cookies as Record<string, unknown>)[name];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
