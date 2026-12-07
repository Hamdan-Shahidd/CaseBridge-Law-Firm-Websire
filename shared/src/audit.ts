/** Reading the activity log (M10). It can only be read: entries are never changed. */
import { z } from 'zod';
import { dateSchema } from './booking.js';
import { objectIdSchema, paginationQuerySchema } from './common.js';
import { ROLES } from './roles.js';

export const auditQuerySchema = paginationQuerySchema.extend({
  userId: objectIdSchema.optional(),
  entity: z.string().max(60).optional(),
  action: z.string().max(80).optional(),
  /** Days in Pakistan, both included. */
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  /** Everything recorded about one case, found by its number. */
  caseNumber: z.string().trim().max(40).optional(),
});

export const auditEntrySchema = z.object({
  id: z.string(),
  at: z.string(),
  /** Null for someone not signed in. */
  user: z.object({ id: z.string(), name: z.string(), role: z.enum(ROLES) }).nullable(),
  action: z.string(),
  entity: z.string(),
  entityId: z.string().nullable(),
  /** What the record is called now: a file, case number or person. */
  record: z.string().nullable(),
  caseNumber: z.string().nullable(),
  ip: z.string().nullable(),
  /** Reached through the client portal or the firm's pages, where that is recorded. */
  via: z.string().nullable(),
});

export const auditFiltersSchema = z.object({
  users: z.array(z.object({ id: z.string(), name: z.string() })),
  entities: z.array(z.string()),
  actions: z.array(z.string()),
});

export type AuditQuery = z.output<typeof auditQuerySchema>;
export type AuditEntryView = z.infer<typeof auditEntrySchema>;
