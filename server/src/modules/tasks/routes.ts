import {
  createTaskSchema,
  idParamsSchema,
  listTasksQuerySchema,
  updateTaskSchema,
  type CreateTask,
  type ListTasksQuery,
  type UpdateTask,
} from '@casebridge/shared';
import type { RequestHandler } from 'express';
import type { Env } from '../../config/env.js';
import { validated } from '../../http/request-info.js';
import { idOf, send } from '../../http/respond.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { validate } from '../../middleware/validate.js';
import { caseActor } from '../cases/controller.js';
import type { Notifier } from '../notify/notifier.js';
import { createTaskService } from './service.js';

export function taskRoutes(deps: { env: Env; notifier: Notifier }): RouteDefinition[] {
  const tasks = createTaskService(deps);
  const read = { permission: 'tasks.read' } as const;
  const write = { permission: 'tasks.write' } as const;
  const byId = validate({ params: idParamsSchema });

  const list: RequestHandler = async (req, res) => {
    const query = validated<ListTasksQuery>(res.locals, 'query');
    send(res, await tasks.list(query, caseActor(req, res)));
  };
  const assignees: RequestHandler = async (req, res) => {
    send(res, { people: await tasks.assignees(idOf(res), caseActor(req, res)) });
  };
  const create: RequestHandler = async (req, res) => {
    const input = validated<CreateTask>(res.locals, 'body');
    send(res, { task: await tasks.create(idOf(res), input, caseActor(req, res)) }, 201);
  };
  const update: RequestHandler = async (req, res) => {
    const changes = validated<UpdateTask>(res.locals, 'body');
    send(res, { task: await tasks.update(idOf(res), changes, caseActor(req, res)) });
  };
  const withBody = <T extends Parameters<typeof validate>[0]['body']>(body: T) =>
    validate({ params: idParamsSchema, body });

  return [
    route('get', '/api/v1/tasks', read, validate({ query: listTasksQuerySchema }), list),
    route('get', '/api/v1/cases/:id/assignees', write, byId, assignees),
    route('post', '/api/v1/cases/:id/tasks', write, withBody(createTaskSchema), create),
    route('patch', '/api/v1/tasks/:id', write, withBody(updateTaskSchema), update),
  ];
}
