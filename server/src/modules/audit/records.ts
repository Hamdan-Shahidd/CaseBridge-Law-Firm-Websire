/** What the records named in the activity log are called now, and which case they belong to. */
import mongoose, { Types } from 'mongoose';
import { ArticleModel } from '../articles/model.js';
import { ConsultationModel } from '../bookings/model.js';
import { CaseModel } from '../cases/model.js';
import { DocumentRequestModel } from '../checklists/model.js';
import { CaseDocumentModel } from '../documents/model.js';
import { EnquiryModel } from '../enquiries/model.js';
import { HearingModel } from '../hearings/model.js';
import { MessageModel } from '../messages/model.js';
import { TaskModel } from '../tasks/model.js';
import { UserModel } from '../users/model.js';

export interface Logged {
  entity: string;
  entityId?: Types.ObjectId | null | undefined;
  meta?: Record<string, unknown> | undefined;
}

interface Found {
  record: string | null;
  caseId: string | null;
}

type Lookup = (ids: Types.ObjectId[]) => Promise<[string, (entry: Logged) => Found][]>;

const among = (ids: Types.ObjectId[]) => ({ _id: mongoose.trusted({ $in: ids }) });
const named = (record: string | null, caseId: unknown = null): Found => ({
  record,
  // Stored as text or as an id, which writes itself as the same text.
  caseId:
    typeof caseId === 'string'
      ? caseId
      : caseId instanceof Types.ObjectId
        ? caseId.toString()
        : null,
});

const LOOKUPS: Record<string, Lookup> = {
  case: async (ids) =>
    (await CaseModel.find(among(ids), { title: 1 }).lean()).map((r) => [
      r._id.toString(),
      () => named(r.title, r._id),
    ]),
  document: async (ids) =>
    (await CaseDocumentModel.find(among(ids), { fileName: 1, caseId: 1 }).lean()).map((r) => [
      r._id.toString(),
      () => named(r.fileName, r.caseId),
    ]),
  user: async (ids) =>
    (await UserModel.find(among(ids), { name: 1 }).lean()).map((r) => [
      r._id.toString(),
      () => named(r.name),
    ]),
  // A downloaded attachment is named; a message itself has no name.
  message: async (ids) =>
    (await MessageModel.find(among(ids), { caseId: 1, attachments: 1 }).lean()).map((r) => [
      r._id.toString(),
      (entry) => {
        const file = r.attachments.find((a) => a._id.toString() === entry.meta?.attachmentId);
        return named(file?.fileName ?? null, r.caseId);
      },
    ]),
  hearing: async (ids) =>
    (await HearingModel.find(among(ids), { date: 1, caseId: 1 }).lean()).map((r) => [
      r._id.toString(),
      () => named(r.date, r.caseId),
    ]),
  task: async (ids) =>
    (await TaskModel.find(among(ids), { title: 1, caseId: 1 }).lean()).map((r) => [
      r._id.toString(),
      () => named(r.title, r.caseId),
    ]),
  documentRequest: async (ids) =>
    (await DocumentRequestModel.find(among(ids), { caseId: 1, items: 1 }).lean()).map((r) => [
      r._id.toString(),
      (entry) => {
        const item = r.items.find((i) => i._id.toString() === entry.meta?.itemId);
        return named(item?.label ?? null, r.caseId);
      },
    ]),
  enquiry: async (ids) =>
    (await EnquiryModel.find(among(ids), { name: 1 }).lean()).map((r) => [
      r._id.toString(),
      () => named(r.name),
    ]),
  consultation: async (ids) =>
    (await ConsultationModel.find(among(ids), { visitor: 1 }).lean()).map((r) => [
      r._id.toString(),
      () => named(r.visitor?.name ?? null),
    ]),
  article: async (ids) =>
    (await ArticleModel.find(among(ids), { title: 1 }).lean()).map((r) => [
      r._id.toString(),
      () => named(r.title),
    ]),
};

/** For each entry, in order: the record's name and the id of its case. */
export async function describeRecords(entries: Logged[]): Promise<Found[]> {
  const wanted = new Map<string, Types.ObjectId[]>();
  for (const { entity, entityId } of entries) {
    if (entityId && LOOKUPS[entity]) wanted.set(entity, [...(wanted.get(entity) ?? []), entityId]);
  }
  const found = new Map<string, (entry: Logged) => Found>();
  await Promise.all(
    [...wanted].map(async ([entity, ids]) => {
      const results = (await LOOKUPS[entity]?.(ids)) ?? [];
      for (const [id, describe] of results) found.set(`${entity}:${id}`, describe);
    }),
  );
  return entries.map((entry) => {
    const describe = found.get(`${entry.entity}:${entry.entityId?.toString()}`);
    if (describe) return describe(entry);
    const caseId = entry.meta?.caseId;
    const key = entry.meta?.key;
    return named(typeof key === 'string' ? key : null, caseId);
  });
}

/** The ids of everything that belongs to a case, so that its whole history can be found. */
export async function idsOfCase(caseId: Types.ObjectId): Promise<Types.ObjectId[]> {
  const groups = await Promise.all(
    [CaseDocumentModel, HearingModel, DocumentRequestModel, MessageModel, TaskModel].map(
      async (kind) => {
        const records = await (kind as typeof TaskModel).find({ caseId }, { _id: 1 }).lean();
        return records.map((r) => r._id);
      },
    ),
  );
  return [caseId, ...groups.flat()];
}
