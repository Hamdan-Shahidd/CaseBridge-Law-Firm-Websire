import jwt from 'jsonwebtoken';
import type { Env } from '../../config/env.js';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

const ISSUER = 'casebridge-api';
const AUDIENCE = 'casebridge';

export interface AccessTokenClaims {
  userId: string;
  sessionVersion: number;
}

export function signAccessToken(env: Env, claims: AccessTokenClaims): string {
  return jwt.sign({ sv: claims.sessionVersion }, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    subject: claims.userId,
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
  });
}

export type VerifyResult =
  { ok: true; claims: AccessTokenClaims } | { ok: false; reason: 'expired' | 'invalid' };

export function verifyAccessToken(env: Env, token: string): VerifyResult {
  try {
    // The algorithm is pinned, so a token claiming "none" or another algorithm is refused.
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    if (typeof payload !== 'object' || typeof payload.sub !== 'string') {
      return { ok: false, reason: 'invalid' };
    }
    const sv: unknown = payload.sv;
    if (typeof sv !== 'number') return { ok: false, reason: 'invalid' };
    return { ok: true, claims: { userId: payload.sub, sessionVersion: sv } };
  } catch (error) {
    return { ok: false, reason: error instanceof jwt.TokenExpiredError ? 'expired' : 'invalid' };
  }
}
