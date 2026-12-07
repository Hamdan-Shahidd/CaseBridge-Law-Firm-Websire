import type {
  ApiSuccessBody,
  ForgotPasswordRequest,
  LoginRequest,
  SetPasswordRequest,
  User,
  UpdateLanguage,
} from '@casebridge/shared';
import type { RequestHandler, Response } from 'express';
import type { Env } from '../../config/env.js';
import { clientInfo, validated } from '../../http/request-info.js';
import { currentUser } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import { toUserDto } from '../users/dto.js';
import { UserModel } from '../users/model.js';
import { clearSessionCookies, readCookie, REFRESH_COOKIE, setSessionCookies } from './cookies.js';
import type { AuthService, SignedIn } from './service.js';
import { endSession, rotateSession } from './sessions.js';

export function createAuthController(env: Env, auth: AuthService) {
  function signedIn(res: Response, { user, tokens }: SignedIn): void {
    setSessionCookies(res, env, tokens);
    res.json({ data: { user: toUserDto(user) } } satisfies ApiSuccessBody<{ user: User }>);
  }

  return {
    login: (async (req, res) => {
      signedIn(res, await auth.login(validated<LoginRequest>(res.locals, 'body'), clientInfo(req)));
    }) satisfies RequestHandler,

    refresh: (async (req, res) => {
      const token = readCookie(req.cookies, REFRESH_COOKIE);
      if (!token) throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in again.');
      signedIn(res, await rotateSession(env, token, clientInfo(req)));
    }) satisfies RequestHandler,

    logout: (async (req, res) => {
      const token = readCookie(req.cookies, REFRESH_COOKIE);
      if (token) await endSession(token);
      clearSessionCookies(res, env);
      res.status(204).end();
    }) satisfies RequestHandler,

    me: (async (_req, res) => {
      const user = await UserModel.findById(currentUser(res).id).lean();
      if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
      res.json({ data: { user: toUserDto(user) } } satisfies ApiSuccessBody<{ user: User }>);
    }) satisfies RequestHandler,

    updateLanguage: (async (req, res) => {
      const { language } = validated<UpdateLanguage>(res.locals, 'body');
      const user = await UserModel.findByIdAndUpdate(
        currentUser(res).id,
        { language },
        { returnDocument: 'after' },
      ).lean();
      if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
      await audit({
        action: 'user.update',
        entity: 'user',
        userId: user._id,
        entityId: user._id,
        ip: clientInfo(req).ip,
        meta: { fields: ['language'] },
      });
      res.json({ data: { user: toUserDto(user) } } satisfies ApiSuccessBody<{ user: User }>);
    }) satisfies RequestHandler,

    forgotPassword: (async (req, res) => {
      await auth.requestPasswordReset(
        validated<ForgotPasswordRequest>(res.locals, 'body'),
        clientInfo(req),
      );
      // The same answer whether or not the account exists.
      res.status(202).json({ data: { accepted: true } });
    }) satisfies RequestHandler,

    resetPassword: (async (req, res) => {
      signedIn(
        res,
        await auth.resetPassword(
          validated<SetPasswordRequest>(res.locals, 'body'),
          clientInfo(req),
        ),
      );
    }) satisfies RequestHandler,

    acceptInvite: (async (req, res) => {
      signedIn(
        res,
        await auth.acceptInvite(validated<SetPasswordRequest>(res.locals, 'body'), clientInfo(req)),
      );
    }) satisfies RequestHandler,
  };
}
