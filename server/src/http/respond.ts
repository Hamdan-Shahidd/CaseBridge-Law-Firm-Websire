import type { ApiSuccessBody, Role } from '@casebridge/shared';
import type { Request, Response } from 'express';
import { currentUser } from '../middleware/auth.js';
import type { Actor } from '../modules/users/service.js';
import { validated } from './request-info.js';

export function send<T>(res: Response, data: T, status = 200): void {
  res.status(status).json({ data } satisfies ApiSuccessBody<T>);
}

/** Who is acting, for services and the audit log. Only behind requireAuth. */
export function actorOf(req: Request, res: Response): Actor {
  return { id: currentUser(res).id, ip: req.ip };
}

/** The same, with the role for record-level access rules. */
export function roleActorOf(req: Request, res: Response): Actor & { role: Role } {
  return { ...actorOf(req, res), role: currentUser(res).role };
}

export const idOf = (res: Response) => validated<{ id: string }>(res.locals, 'params').id;

export const slugOf = (res: Response) => validated<{ slug: string }>(res.locals, 'params').slug;
