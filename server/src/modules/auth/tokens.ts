import { createHash, randomBytes } from 'node:crypto';

/** 32 random bytes as base64url: 43 characters, matching `linkTokenSchema` in shared. */
export function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Only this hash is stored, so a database leak does not expose usable tokens. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
