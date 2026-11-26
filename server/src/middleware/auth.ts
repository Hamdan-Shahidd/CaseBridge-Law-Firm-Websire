import { AUTH_ERRORS, PERMISSIONS, type Permission, type Role } from '@casebridge/shared';
import type { RequestHandler, Response } from 'express';
import mongoose from 'mongoose';
import type { Env } from '../config/env.js';
import { verifyAccessToken } from '../modules/auth/access-token.js';
import { ACCESS_COOKIE, readCookie } from '../modules/auth/cookies.js';
import { UserModel } from '../modules/users/model.js';
import type { AuthUser } from '../types/express.js';
import { AppError } from './errors.js';

const unauthenticated = () =>
  new AppError(401, AUTH_ERRORS.unauthenticated, 'Please sign in to continue.');

/**
 * Checks the access-token cookie, then loads the user. Role, active flag and session version come
 * from the database, so deactivation, role changes and password resets apply on the next request.
 */
export function createRequireAuth(env: Env): RequestHandler {
  return async (req, res, next) => {
    const token = readCookie(req.cookies, ACCESS_COOKIE);
    if (!token) throw unauthenticated();

    const result = verifyAccessToken(env, token);
    if (!result.ok) {
      if (result.reason === 'expired') {
        throw new AppError(401, AUTH_ERRORS.tokenExpired, 'Your session has expired.');
      }
      throw unauthenticated();
    }

    const { userId, sessionVersion } = result.claims;
    if (!mongoose.isValidObjectId(userId)) throw unauthenticated();

    const user = await UserModel.findById(userId, {
      name: 1,
      email: 1,
      role: 1,
      language: 1,
      isActive: 1,
      sessionVersion: 1,
    }).lean();
    if (!user?.isActive || user.sessionVersion !== sessionVersion) throw unauthenticated();

    res.locals.user = {
      id: user._id.toString(),
      role: user.role,
      name: user.name,
      email: user.email,
      language: user.language,
    };
    next();
  };
}

/** The user set by requireAuth. Use only in handlers behind it. */
export function currentUser(res: Response): AuthUser {
  const { user } = res.locals;
  if (!user) throw unauthenticated();
  return user;
}

export function requireRole(...roles: readonly Role[]): RequestHandler {
  return (_req, res, next) => {
    if (!roles.includes(currentUser(res).role)) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this.');
    }
    next();
  };
}

export function requirePermission(permission: Permission): RequestHandler {
  return requireRole(...PERMISSIONS[permission]);
}
