/** Reading the activity log. Admins only, and nothing here can change an entry. */
import type { AuditEntryView, AuditQuery, Paginated } from '@casebridge/shared';
import mongoose, { type QueryFilter, type Types } from 'mongoose';
import { addDaysToDate, toUtc } from '../../lib/time.js';
import { CaseModel } from '../cases/model.js';
import { UserModel } from '../users/model.js';
import { AuditLogModel, type AuditLog } from './model.js';
import { describeRecords, idsOfCase } from './records.js';

async function filterOf(query: AuditQuery): Promise<QueryFilter<AuditLog> | null> {
  const { userId, entity, action, from, to, caseNumber } = query;
  const at = {
    ...(from && { $gte: toUtc(from, '00:00') }),
    ...(to && { $lt: toUtc(addDaysToDate(to, 1), '00:00') }),
  };
  const filter: Record<string, unknown> = {
    ...(userId && { userId }),
    ...(entity && { entity }),
    ...(action && { action }),
    ...((from || to) && { at: mongoose.trusted(at) }),
  };
  if (!caseNumber) return filter;

  const found = await CaseModel.findOne({ caseNumber }, { _id: 1 }).lean();
  if (!found) return null;
  const ids = await idsOfCase(found._id);
  filter.$or = [
    { entityId: mongoose.trusted({ $in: ids }) },
    // Some entries name only the case, written as text or as an id.
    { 'meta.caseId': mongoose.trusted({ $in: [found._id.toString(), found._id] }) },
  ];
  return filter;
}

type Entry = AuditLog & { _id: Types.ObjectId };

async function toViews(entries: Entry[]): Promise<AuditEntryView[]> {
  const records = await describeRecords(entries);
  const userIds = entries.flatMap((entry) => entry.userId ?? []);
  const caseIds = records.flatMap((r) =>
    r.caseId && mongoose.isValidObjectId(r.caseId) ? [r.caseId] : [],
  );
  const [users, cases] = await Promise.all([
    UserModel.find({ _id: mongoose.trusted({ $in: userIds }) }, { name: 1, role: 1 }).lean(),
    CaseModel.find({ _id: mongoose.trusted({ $in: caseIds }) }, { caseNumber: 1 }).lean(),
  ]);
  const people = new Map(users.map((u) => [u._id.toString(), u]));
  const numbers = new Map(cases.map((c) => [c._id.toString(), c.caseNumber]));

  return entries.map((entry, index) => {
    const person = entry.userId ? people.get(entry.userId.toString()) : undefined;
    const meta = entry.meta as Record<string, unknown> | undefined;
    return {
      id: entry._id.toString(),
      at: entry.at.toISOString(),
      user: person ? { id: person._id.toString(), name: person.name, role: person.role } : null,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId?.toString() ?? null,
      record: records[index]?.record ?? null,
      caseNumber: numbers.get(records[index]?.caseId ?? '') ?? null,
      ip: entry.ip ?? null,
      via: typeof meta?.via === 'string' ? meta.via : null,
    };
  });
}

export const auditViewer = {
  /** The newest first. */
  async list(query: AuditQuery): Promise<Paginated<AuditEntryView>> {
    const { page, limit } = query;
    const filter = await filterOf(query);
    if (!filter) return { items: [], page, limit, total: 0 };
    const [entries, total] = await Promise.all([
      AuditLogModel.find(filter)
        .sort({ at: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<Entry[]>(),
      AuditLogModel.countDocuments(filter),
    ]);
    return { items: await toViews(entries), page, limit, total };
  },

  /** The choices for the filters: whoever and whatever appears in the log. */
  async filters() {
    const [userIds, entities, actions] = await Promise.all([
      AuditLogModel.distinct('userId'),
      AuditLogModel.distinct('entity'),
      AuditLogModel.distinct('action'),
    ]);
    const users = await UserModel.find(
      { _id: mongoose.trusted({ $in: userIds.filter(Boolean) }) },
      { name: 1 },
    )
      .sort({ name: 1 })
      .lean();
    return {
      users: users.map((u) => ({ id: u._id.toString(), name: u.name })),
      entities: [...entities].sort(),
      actions: [...actions].sort(),
    };
  },
};
