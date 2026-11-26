import {
  AUTH_ERRORS,
  VALIDATION,
  type ForgotPasswordRequest,
  type LoginRequest,
  type SetPasswordRequest,
} from '@casebridge/shared';
import type { Env } from '../../config/env.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import type { Notifier } from '../notify/notifier.js';
import { UserModel, type UserDocument } from '../users/model.js';
import type { SessionTokens } from './cookies.js';
import type { LinkPurpose } from './link.model.js';
import { consumeLinkToken, findUsableLinkToken, issueLinkToken, RESET_TTL_MS } from './links.js';
import {
  hashPassword,
  passwordMatchesEmail,
  spendPasswordCheckTime,
  verifyPassword,
} from './passwords.js';
import { revokeAllSessions, startSession, type ClientInfo } from './sessions.js';

export const MAX_FAILED_LOGINS = 5;
export const LOCK_DURATION_MS = 15 * 60_000;

export interface SignedIn {
  user: UserDocument;
  tokens: SessionTokens;
}

const invalidCredentials = () =>
  new AppError(401, AUTH_ERRORS.invalidCredentials, 'The email or password is incorrect.');

const invalidLink = () =>
  new AppError(
    400,
    AUTH_ERRORS.invalidLink,
    'This link is invalid or has expired. Ask for a new one.',
  );

export function createAuthService(deps: { env: Env; notifier: Notifier }) {
  const { env, notifier } = deps;

  /**
   * Counts a failed password in one atomic update, so parallel attempts cannot race past the
   * limit. Returns true when this attempt is the one that locked the account.
   */
  async function recordFailedLogin(user: UserDocument, now: Date): Promise<boolean> {
    const lockUntil = new Date(now.getTime() + LOCK_DURATION_MS);
    const isLocked = { $gt: ['$lockUntil', now] };
    const lockExpired = {
      $and: [{ $ne: [{ $ifNull: ['$lockUntil', null] }, null] }, { $lte: ['$lockUntil', now] }],
    };

    const before = await UserModel.findOneAndUpdate(
      { _id: user._id },
      [
        {
          $set: {
            _next: {
              $cond: [
                isLocked,
                null,
                { $cond: [lockExpired, 1, { $add: [{ $ifNull: ['$failedLogins', 0] }, 1] }] },
              ],
            },
          },
        },
        {
          $set: {
            failedLogins: {
              $cond: [
                { $eq: ['$_next', null] },
                '$failedLogins',
                { $cond: [{ $gte: ['$_next', MAX_FAILED_LOGINS] }, 0, '$_next'] },
              ],
            },
            lockUntil: {
              $cond: [
                { $eq: ['$_next', null] },
                '$lockUntil',
                { $cond: [{ $gte: ['$_next', MAX_FAILED_LOGINS] }, lockUntil, null] },
              ],
            },
          },
        },
        { $unset: '_next' },
      ],
      { returnDocument: 'before', updatePipeline: true },
    ).lean();
    if (!before) return false;

    // Work out from the state just before our update whether this attempt crossed the limit.
    const previousLock = before.lockUntil ?? null;
    if (previousLock && previousLock > now) return false;
    const expired = previousLock !== null && previousLock <= now;
    const count = expired ? 1 : (before.failedLogins ?? 0) + 1;
    return count >= MAX_FAILED_LOGINS;
  }

  async function onAccountLocked(user: UserDocument, client: ClientInfo): Promise<void> {
    await audit({
      action: 'auth.locked',
      entity: 'user',
      userId: user._id,
      entityId: user._id,
      ip: client.ip,
    });
    await notifier.notify({
      to: user.email,
      userId: user._id,
      templateKey: 'account-locked',
      data: { name: user.name },
      language: user.language,
    });
  }

  async function failedLogin(user: UserDocument | null, client: ClientInfo, reason: string) {
    await audit({
      action: 'auth.login.failed',
      entity: 'user',
      userId: user?._id,
      entityId: user?._id,
      ip: client.ip,
      meta: { reason },
    });
    return invalidCredentials();
  }

  /** Checks a link token and the new password without using the token up. */
  async function checkPasswordLink(
    purpose: LinkPurpose,
    { token, password }: SetPasswordRequest,
  ): Promise<{ user: UserDocument; consume: () => Promise<boolean> }> {
    const link = await findUsableLinkToken(token, purpose);
    if (!link) throw invalidLink();

    const user = await UserModel.findById(link.userId);
    if (!user?.isActive) throw invalidLink();
    if (purpose === 'invite' && user.passwordHash) throw invalidLink();

    if (passwordMatchesEmail(password, user.email)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request', [
        { path: 'body.password', message: VALIDATION.passwordMatchesEmail },
      ]);
    }
    return { user, consume: () => consumeLinkToken(link._id) };
  }

  async function setPassword(user: UserDocument, password: string): Promise<void> {
    user.passwordHash = await hashPassword(password, env.BCRYPT_ROUNDS);
    user.passwordChangedAt = new Date();
    user.failedLogins = 0;
    user.lockUntil = null;
  }

  return {
    async login({ email, password }: LoginRequest, client: ClientInfo): Promise<SignedIn> {
      const now = new Date();
      const user = await UserModel.findOne({ email });

      if (!user?.isActive || !user.passwordHash) {
        await spendPasswordCheckTime(password, env.BCRYPT_ROUNDS);
        throw await failedLogin(user, client, user ? 'not-active' : 'unknown-email');
      }

      const correct = await verifyPassword(password, user.passwordHash);

      if (user.lockUntil && user.lockUntil > now) {
        throw await failedLogin(user, client, 'locked');
      }

      if (!correct) {
        if (await recordFailedLogin(user, now)) await onAccountLocked(user, client);
        throw await failedLogin(user, client, 'wrong-password');
      }

      user.failedLogins = 0;
      user.lockUntil = null;
      user.lastLoginAt = now;
      await user.save();

      const tokens = await startSession(env, user, client);
      await audit({
        action: 'auth.login',
        entity: 'user',
        userId: user._id,
        entityId: user._id,
        ip: client.ip,
      });
      return { user, tokens };
    },

    /** Emails a reset link if the account exists and is active. Says nothing either way. */
    async requestPasswordReset({ email }: ForgotPasswordRequest, client: ClientInfo) {
      const user = await UserModel.findOne({ email, isActive: true });
      if (!user) return;

      const token = await issueLinkToken({
        userId: user._id,
        purpose: 'reset',
        ttlMs: RESET_TTL_MS,
      });
      await notifier.notify({
        to: user.email,
        userId: user._id,
        templateKey: 'password-reset',
        data: { name: user.name, link: `${env.APP_URL}/reset-password#token=${token}` },
        language: user.language,
      });
      await audit({
        action: 'auth.reset.requested',
        entity: 'user',
        userId: user._id,
        entityId: user._id,
        ip: client.ip,
      });
    },

    async resetPassword(input: SetPasswordRequest, client: ClientInfo): Promise<SignedIn> {
      const { user, consume } = await checkPasswordLink('reset', input);
      if (!(await consume())) throw invalidLink();

      await setPassword(user, input.password);
      user.sessionVersion += 1;
      await user.save();
      await revokeAllSessions(user._id);

      await notifier.notify({
        to: user.email,
        userId: user._id,
        templateKey: 'password-changed',
        data: { name: user.name },
        language: user.language,
      });
      await audit({
        action: 'auth.password.reset',
        entity: 'user',
        userId: user._id,
        entityId: user._id,
        ip: client.ip,
      });
      return { user, tokens: await startSession(env, user, client) };
    },

    async acceptInvite(input: SetPasswordRequest, client: ClientInfo): Promise<SignedIn> {
      const { user, consume } = await checkPasswordLink('invite', input);
      if (!(await consume())) throw invalidLink();

      await setPassword(user, input.password);
      user.lastLoginAt = new Date();
      await user.save();

      await audit({
        action: 'auth.invite.accepted',
        entity: 'user',
        userId: user._id,
        entityId: user._id,
        ip: client.ip,
      });
      return { user, tokens: await startSession(env, user, client) };
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
