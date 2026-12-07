/** The audit entry for anything done to a case. Field names and ids only, never values. */
import { audit } from '../audit/service.js';
import type { Actor } from '../users/service.js';

export function recordCase(
  actor: Actor,
  action: string,
  caseId: unknown,
  meta?: Record<string, unknown>,
) {
  return audit({
    action,
    entity: 'case',
    userId: actor.id,
    entityId: caseId as string,
    ip: actor.ip,
    meta,
  });
}
