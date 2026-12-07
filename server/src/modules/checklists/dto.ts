/** Checklist records as sent out: one shape for the firm and a narrower one for the client. */
import type { ChecklistCounts, DocumentRequest, PortalDocumentRequest } from '@casebridge/shared';
import mongoose from 'mongoose';
import { userNames } from '../cases/dto.js';
import { ClientModel } from '../clients/model.js';
import { CaseDocumentModel } from '../documents/model.js';
import type { ChecklistItemRecord, DocumentRequestRecord } from './model.js';

export const wanted = (items: ChecklistItemRecord[]) => items.filter((item) => !item.withdrawnAt);

export function countItems(items: ChecklistItemRecord[]): ChecklistCounts {
  const counts = { total: 0, needed: 0, inReview: 0, accepted: 0 };
  for (const item of wanted(items)) {
    counts.total += 1;
    if (item.status === 'submitted') counts.inReview += 1;
    else if (item.status === 'accepted') counts.accepted += 1;
    else counts.needed += 1;
  }
  return counts;
}

/** The files behind these items that the firm has not removed. */
async function filesOf(requests: DocumentRequestRecord[]) {
  const ids = requests.flatMap((r) => r.items.flatMap((i) => (i.documentId ? [i.documentId] : [])));
  const documents = await CaseDocumentModel.find(
    { _id: mongoose.trusted({ $in: ids }), isActive: true },
    { fileName: 1, size: 1, version: 1 },
  ).lean();
  return new Map(documents.map((document) => [document._id.toString(), document]));
}

type Files = Awaited<ReturnType<typeof filesOf>>;

const fileOf = (item: ChecklistItemRecord, files: Files) =>
  item.documentId ? files.get(item.documentId.toString()) : undefined;

export async function toTeamRequests(
  requests: DocumentRequestRecord[],
): Promise<DocumentRequest[]> {
  const [files, names, clients] = await Promise.all([
    filesOf(requests),
    userNames(
      requests.flatMap((r) => [r.createdBy, ...r.items.flatMap((i) => i.reviewedBy ?? [])]),
    ),
    ClientModel.find(
      { _id: mongoose.trusted({ $in: requests.map((r) => r.clientId) }) },
      { name: 1 },
    ).lean(),
  ]);
  const clientNames = new Map(clients.map((client) => [client._id.toString(), client.name]));

  return requests.map((request) => ({
    id: request._id.toString(),
    caseId: request.caseId.toString(),
    clientId: request.clientId.toString(),
    clientName: clientNames.get(request.clientId.toString()) ?? '',
    dueDate: request.dueDate ?? null,
    createdAt: request.createdAt.toISOString(),
    createdByName: names.get(request.createdBy.toString()) ?? null,
    items: wanted(request.items).map((item) => {
      const file = fileOf(item, files);
      return {
        id: item._id.toString(),
        label: item.label,
        status: item.status,
        rejectReason: item.rejectReason ?? null,
        file: file
          ? {
              documentId: file._id.toString(),
              fileName: file.fileName,
              size: file.size,
              version: file.version,
            }
          : null,
        submittedAt: item.submittedAt?.toISOString() ?? null,
        reviewedAt: item.reviewedAt?.toISOString() ?? null,
        reviewedByName: item.reviewedBy ? (names.get(item.reviewedBy.toString()) ?? null) : null,
      };
    }),
  }));
}

/** For the client the request was made to. Never who reviewed it. */
export async function toPortalRequests(
  requests: DocumentRequestRecord[],
): Promise<PortalDocumentRequest[]> {
  const files = await filesOf(requests);
  return requests.map((request) => ({
    id: request._id.toString(),
    dueDate: request.dueDate ?? null,
    createdAt: request.createdAt.toISOString(),
    items: wanted(request.items).map((item) => {
      const file = fileOf(item, files);
      return {
        id: item._id.toString(),
        label: item.label,
        status: item.status,
        rejectReason: item.status === 'rejected' ? (item.rejectReason ?? null) : null,
        file: file ? { fileName: file.fileName, size: file.size } : null,
        submittedAt: item.submittedAt?.toISOString() ?? null,
      };
    }),
  }));
}
