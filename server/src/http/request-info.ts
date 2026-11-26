import type { Request } from 'express';
import type { ClientInfo } from '../modules/auth/sessions.js';

export function clientInfo(req: Request): ClientInfo {
  return { ip: req.ip, userAgent: req.get('user-agent') };
}

/** Parsed input from `validate()`. Never read req.body or req.query directly after validation. */
export function validated<T>(locals: Express.Locals, part: 'params' | 'query' | 'body'): T {
  return locals.validated?.[part] as T;
}
