import { AUTH_ERRORS } from '@casebridge/shared';
import { randomUUID } from 'node:crypto';
import type { Types } from 'mongoose';
import type { Env } from '../../config/env.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import { UserModel, type UserDocument } from '../users/model.js';
import { signAccessToken } from './access-token.js';
import type { SessionTokens } from './cookies.js';
import { SessionModel } from './session.model.js';
import { hashToken, randomToken } from './tokens.js';

/** A refresh token unused for this long expires. */
export const REFRESH_IDLE_MS = 7 * 24 * 60 * 60_000;
/** However often it is refreshed, a login lasts at most this long. */
export const FAMILY_LIFETIME_MS = 30 * 24 * 60 * 60_000;
/** A rotated token shown again within this window is a second tab refreshing, not theft. */
export const REFRESH_RACE_WINDOW_MS = 10_000;

export interface ClientInfo {
  ip?: string | undefined;
  userAgent?: string | undefined;
}

const notSignedIn = () => new AppError(401, AUTH_ERRORS.unauthenticated, 'Please sign in again.');

async function issueRefreshToken(options: {
  user: UserDocument;
  familyId: string;
  familyExpiresAt: Date;
  sessionVersion: number;
  client: ClientInfo;
}): Promise<{ refreshToken: string; refreshExpiresAt: Date }> {
  const now = Date.now();
  const refreshToken = randomToken();
  const refreshExpiresAt = new Date(
    Math.min(now + REFRESH_IDLE_MS, options.familyExpiresAt.getTime()),
  );
  await SessionModel.create({
    userId: options.user._id,
    familyId: options.familyId,
    tokenHash: hashToken(refreshToken),
    sessionVersion: options.sessionVersion,
    expiresAt: refreshExpiresAt,
    familyExpiresAt: options.familyExpiresAt,
    ip: options.client.ip ?? null,
    userAgent: options.client.userAgent?.slice(0, 200) ?? null,
  });
  return { refreshToken, refreshExpiresAt };
}

function accessTokenFor(env: Env, user: UserDocument): string {
  return signAccessToken(env, { userId: user.id, sessionVersion: user.sessionVersion });
}

/** Starts a new login: a new token family. */
export async function startSession(
  env: Env,
  user: UserDocument,
  client: ClientInfo,
): Promise<SessionTokens> {
  const refresh = await issueRefreshToken({
    user,
    familyId: randomUUID(),
    familyExpiresAt: new Date(Date.now() + FAMILY_LIFETIME_MS),
    sessionVersion: user.sessionVersion,
    client,
  });
  return { accessToken: accessTokenFor(env, user), ...refresh };
}

async function revokeFamily(familyId: string): Promise<void> {
  await SessionModel.updateMany({ familyId, revokedAt: null }, { revokedAt: new Date() });
}

/** Ends every session of a user, for example after a password reset or deactivation. */
export async function revokeAllSessions(userId: Types.ObjectId | string): Promise<void> {
  await SessionModel.updateMany({ userId, revokedAt: null }, { revokedAt: new Date() });
}

/** Ends the session that a refresh token belongs to. Unknown tokens are ignored. */
export async function endSession(refreshToken: string): Promise<void> {
  const session = await SessionModel.findOne({ tokenHash: hashToken(refreshToken) }).lean();
  if (session) await revokeFamily(session.familyId);
}

/**
 * Swaps a refresh token for a new pair. The old token is marked used in the same atomic step, so
 * two requests cannot both use it.
 */
export async function rotateSession(
  env: Env,
  refreshToken: string,
  client: ClientInfo,
): Promise<{ user: UserDocument; tokens: SessionTokens }> {
  const now = new Date();
  const tokenHash = hashToken(refreshToken);

  const claimed = await SessionModel.findOneAndUpdate(
    { tokenHash, usedAt: null, revokedAt: null },
    { usedAt: now },
    { returnDocument: 'before' },
  ).lean();

  if (!claimed) {
    const previous = await SessionModel.findOne({ tokenHash }).lean();
    if (previous?.usedAt && !previous.revokedAt) {
      if (now.getTime() - previous.usedAt.getTime() <= REFRESH_RACE_WINDOW_MS) {
        throw new AppError(401, AUTH_ERRORS.refreshRace, 'The session was just refreshed.');
      }
      // An old token came back after it was replaced: someone may have copied it.
      await revokeFamily(previous.familyId);
      await audit({
        action: 'auth.refresh.reused',
        entity: 'user',
        userId: previous.userId,
        entityId: previous.userId,
        ip: client.ip,
      });
    }
    throw notSignedIn();
  }

  if (claimed.expiresAt <= now || claimed.familyExpiresAt <= now) {
    throw notSignedIn();
  }

  const user = await UserModel.findById(claimed.userId);
  if (
    !user ||
    !user.isActive ||
    !user.passwordHash ||
    user.sessionVersion !== claimed.sessionVersion
  ) {
    await revokeFamily(claimed.familyId);
    throw notSignedIn();
  }

  const refresh = await issueRefreshToken({
    user,
    familyId: claimed.familyId,
    familyExpiresAt: claimed.familyExpiresAt,
    sessionVersion: claimed.sessionVersion,
    client,
  });
  return { user, tokens: { accessToken: accessTokenFor(env, user), ...refresh } };
}
