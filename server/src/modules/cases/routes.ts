import {
  assignLawyersSchema,
  createCaseEventSchema,
  createCaseNoteSchema,
  idParamsSchema,
  listCasesQuerySchema,
  paginationQuerySchema,
  updateCaseSchema,
} from '@casebridge/shared';
import { route, type RouteDefinition } from '../../http/routes.js';
import { validate } from '../../middleware/validate.js';
import { createCaseController } from './controller.js';
import { createNoteService } from './notes.service.js';
import { createCaseService } from './service.js';
import { createTimelineService } from './timeline.service.js';

export function caseRoutes(): RouteDefinition[] {
  const controller = createCaseController({
    cases: createCaseService(),
    timeline: createTimelineService(),
    notes: createNoteService(),
  });
  const base = '/api/v1/cases';
  const read = { permission: 'cases.read' } as const;
  const write = { permission: 'cases.write' } as const;
  const deactivate = { permission: 'cases.deactivate' } as const;
  const byId = validate({ params: idParamsSchema });
  const paged = validate({ params: idParamsSchema, query: paginationQuerySchema });

  return [
    route('get', base, read, validate({ query: listCasesQuerySchema }), controller.list),
    route('get', `${base}/filters`, read, controller.filters),
    route('get', `${base}/:id`, read, byId, controller.get),
    route(
      'patch',
      `${base}/:id`,
      write,
      validate({ params: idParamsSchema, body: updateCaseSchema }),
      controller.update,
    ),
    route(
      'put',
      `${base}/:id/lawyers`,
      { permission: 'cases.assign' },
      validate({ params: idParamsSchema, body: assignLawyersSchema }),
      controller.assign,
    ),
    route('post', `${base}/:id/deactivate`, deactivate, byId, controller.deactivate),
    route('post', `${base}/:id/reactivate`, deactivate, byId, controller.reactivate),
    route('get', `${base}/:id/timeline`, read, paged, controller.timeline),
    route(
      'post',
      `${base}/:id/events`,
      write,
      validate({ params: idParamsSchema, body: createCaseEventSchema }),
      controller.addEvent,
    ),
    route('post', '/api/v1/case-events/:id/hide', write, byId, controller.hideEvent),
    route('get', `${base}/:id/notes`, { permission: 'caseNotes.read' }, paged, controller.notes),
    route(
      'post',
      `${base}/:id/notes`,
      { permission: 'caseNotes.write' },
      validate({ params: idParamsSchema, body: createCaseNoteSchema }),
      controller.addNote,
    ),
    route(
      'post',
      '/api/v1/case-notes/:id/hide',
      { permission: 'caseNotes.write' },
      byId,
      controller.hideNote,
    ),
  ];
}
