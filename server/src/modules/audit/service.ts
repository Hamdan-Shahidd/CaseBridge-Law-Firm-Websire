import type { Types } from 'mongoose';
import { AuditLogModel } from './model.js';

type Id = Types.ObjectId | string | null | undefined;

export interface AuditEntry {
  action: string;
  entity: string;
  userId?: Id;
  entityId?: Id;
  ip?: string | undefined;
  meta?: Record<string, unknown>;
}

/**
 * Records who viewed or changed what. Call it after the access check succeeds. Keep `meta` free of
 * personal data and secrets: field names, not values.
 */
export async function audit(entry: AuditEntry): Promise<void> {
  await AuditLogModel.create({
    action: entry.action,
    entity: entry.entity,
    userId: entry.userId ?? null,
    entityId: entry.entityId ?? null,
    ip: entry.ip ?? null,
    meta: entry.meta,
  });
}
