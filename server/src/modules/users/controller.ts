import type {
  ApiSuccessBody,
  CreateUserRequest,
  ListUsersQuery,
  Paginated,
  UpdateUserRequest,
  User,
} from '@casebridge/shared';
import type { Request, RequestHandler, Response } from 'express';
import { validated } from '../../http/request-info.js';
import { currentUser } from '../../middleware/auth.js';
import type { Actor, UserService } from './service.js';

const actorOf = (req: Request, res: Response): Actor => ({ id: currentUser(res).id, ip: req.ip });
const idOf = (res: Response) => validated<{ id: string }>(res.locals, 'params').id;

export function createUserController(users: UserService) {
  const sendUser = (res: Response, user: User, status = 200) =>
    res.status(status).json({ data: { user } } satisfies ApiSuccessBody<{ user: User }>);

  return {
    list: (async (_req, res) => {
      const page = await users.listUsers(validated<ListUsersQuery>(res.locals, 'query'));
      res.json({ data: page } satisfies ApiSuccessBody<Paginated<User>>);
    }) satisfies RequestHandler,

    create: (async (req, res) => {
      const { user } = await users.createUser(
        validated<CreateUserRequest>(res.locals, 'body'),
        actorOf(req, res),
      );
      sendUser(res, user, 201);
    }) satisfies RequestHandler,

    get: (async (req, res) => {
      sendUser(res, await users.getUser(idOf(res), actorOf(req, res)));
    }) satisfies RequestHandler,

    update: (async (req, res) => {
      sendUser(
        res,
        await users.updateUser(
          idOf(res),
          validated<UpdateUserRequest>(res.locals, 'body'),
          actorOf(req, res),
        ),
      );
    }) satisfies RequestHandler,

    resendInvite: (async (req, res) => {
      await users.resendInvite(idOf(res), actorOf(req, res));
      res.status(204).end();
    }) satisfies RequestHandler,

    deactivate: (async (req, res) => {
      sendUser(res, await users.deactivateUser(idOf(res), actorOf(req, res)));
    }) satisfies RequestHandler,

    reactivate: (async (req, res) => {
      sendUser(res, await users.reactivateUser(idOf(res), actorOf(req, res)));
    }) satisfies RequestHandler,
  };
}
