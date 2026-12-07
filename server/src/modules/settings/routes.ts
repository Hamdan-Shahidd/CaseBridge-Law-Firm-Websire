import { settingsSchema, type Settings } from '@casebridge/shared';
import type { RequestHandler } from 'express';
import { validated } from '../../http/request-info.js';
import { actorOf, send } from '../../http/respond.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { validate } from '../../middleware/validate.js';
import { audit } from '../audit/service.js';
import { SettingsModel, readSettings } from './model.js';

export function settingsRoutes(): RouteDefinition[] {
  const get: RequestHandler = async (_req, res) => {
    send(res, { settings: await readSettings() });
  };
  const save: RequestHandler = async (req, res) => {
    const input = validated<Settings>(res.locals, 'body');
    const actor = actorOf(req, res);
    const officeHours = [...input.officeHours].sort((a, b) => a.day - b.day);
    await SettingsModel.updateOne({ _id: 'firm' }, { ...input, officeHours }, { upsert: true });
    await audit({
      action: 'settings.update',
      entity: 'settings',
      userId: actor.id,
      ip: actor.ip,
    });
    send(res, { settings: await readSettings() });
  };
  const admin = { permission: 'admin.settings' } as const;

  return [
    route('get', '/api/v1/public/settings', { public: true }, get),
    route('get', '/api/v1/admin/settings', admin, get),
    route('put', '/api/v1/admin/settings', admin, validate({ body: settingsSchema }), save),
  ];
}
