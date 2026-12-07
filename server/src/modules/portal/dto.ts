/** The client-safe shapes. List each field; never spread a stored record into one of these. */
import type { PortalCase, PortalCaseDetail } from '@casebridge/shared';
import type { Types } from 'mongoose';
import type { StoredCase } from '../cases/access.js';
import { toEventHearing } from '../cases/dto.js';
import type { CaseEvent } from '../cases/events.model.js';
import type { CaseDocument } from '../documents/model.js';
import type { StoredHearing } from '../hearings/model.js';

export function toPortalCase(record: StoredCase, lawyers: Map<string, string>): PortalCase {
  return {
    id: record._id.toString(),
    caseNumber: record.caseNumber,
    courtCaseNumber: record.courtCaseNumber ?? null,
    title: record.title,
    type: record.type,
    status: record.status,
    court: record.court ?? null,
    lawyers: record.lawyerIds.map((id) => lawyers.get(id.toString()) ?? ''),
    openedAt: record.openedAt.toISOString(),
  };
}

export function toPortalEvent(event: CaseEvent): PortalCaseDetail['events'][number] {
  return {
    type: event.type,
    title: event.title,
    date: event.date.toISOString(),
    hearing: toEventHearing(event.hearing),
  };
}

/** Never the history or the reasons in it. */
export function toPortalHearing(hearing: StoredHearing): PortalCaseDetail['hearings'][number] {
  return {
    id: hearing._id.toString(),
    date: hearing.date,
    time: hearing.time ?? null,
    court: hearing.court ?? null,
    purpose: hearing.purpose,
  };
}

export function toPortalDocument(
  document: CaseDocument & { _id: Types.ObjectId; createdAt: Date },
): PortalCaseDetail['documents'][number] {
  return {
    id: document._id.toString(),
    fileName: document.fileName,
    folder: document.folder,
    version: document.version,
    size: document.size,
    createdAt: document.createdAt.toISOString(),
  };
}
