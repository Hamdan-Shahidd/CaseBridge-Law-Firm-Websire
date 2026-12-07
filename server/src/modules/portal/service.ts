/**
 * What a client sees of their cases. Every value sent is picked field by field in dto.ts, and
 * this module must never read internal notes.
 */
import type { Paginated, PortalCaseDetail, PortalCaseSummary } from '@casebridge/shared';
import mongoose, { type Types } from 'mongoose';
import { caseScope, clientIdsOf, loadCase, type CaseActor } from '../cases/access.js';
import { userNames } from '../cases/dto.js';
import { CaseEventModel } from '../cases/events.model.js';
import { CaseModel } from '../cases/model.js';
import { recordCase } from '../cases/record.js';
import { countItems } from '../checklists/dto.js';
import { DocumentRequestModel, type DocumentRequestRecord } from '../checklists/model.js';
import { CaseDocumentModel } from '../documents/model.js';
import { upcomingHearings } from '../hearings/queries.js';
import { countUnread } from '../messages/queries.js';
import { toPortalCase, toPortalDocument, toPortalEvent, toPortalHearing } from './dto.js';

/** A case's history is short enough to send whole; this only guards against a runaway one. */
const MOST_ENTRIES = 200;

/** What this client has been asked for on a case, and how many messages wait for them. */
async function activity(caseId: Types.ObjectId, clientIds: Types.ObjectId[], userId: string) {
  const [requests, unreadMessages] = await Promise.all([
    DocumentRequestModel.find(
      { caseId, clientId: mongoose.trusted({ $in: clientIds }) },
      { items: 1 },
    ).lean<Pick<DocumentRequestRecord, 'items'>[]>(),
    countUnread(caseId, userId),
  ]);
  return { checklist: countItems(requests.flatMap((r) => r.items)), unreadMessages };
}

export function createPortalService() {
  return {
    async cases(
      { page, limit }: { page: number; limit: number },
      actor: CaseActor,
    ): Promise<Paginated<PortalCaseSummary>> {
      const filter = await caseScope(actor);
      const [records, total, mine] = await Promise.all([
        CaseModel.find(filter)
          // Open cases first: they have no closing date, and nothing sorts before a date.
          .sort({ closedAt: 1, openedAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        CaseModel.countDocuments(filter),
        clientIdsOf(actor.id),
      ]);
      const lawyers = await userNames(records.flatMap((record) => record.lawyerIds));
      const items = await Promise.all(
        records.map(async (record) => {
          const [next] = await upcomingHearings(record._id, 1);
          return {
            ...toPortalCase(record, lawyers),
            ...(await activity(record._id, mine, actor.id)),
            nextHearing: next ? toPortalHearing(next) : null,
          };
        }),
      );
      return { items, page, limit, total };
    },

    async caseDetail(id: string, actor: CaseActor): Promise<PortalCaseDetail> {
      const record = await loadCase(id, actor);
      await recordCase(actor, 'case.view', record._id, { via: 'portal' });
      const mine = await clientIdsOf(actor.id);
      const [events, documents, lawyers, hearings, waiting] = await Promise.all([
        CaseEventModel.find({ caseId: record._id, isActive: true, visibleToClient: true })
          .sort({ date: -1, createdAt: -1 })
          .limit(MOST_ENTRIES)
          .lean(),
        CaseDocumentModel.find({
          caseId: record._id,
          visibility: 'client',
          isCurrent: true,
          isActive: true,
        })
          .sort({ createdAt: -1 })
          .limit(MOST_ENTRIES)
          .lean(),
        userNames(record.lawyerIds),
        upcomingHearings(record._id, MOST_ENTRIES),
        activity(record._id, mine, actor.id),
      ]);
      return {
        case: toPortalCase(record, lawyers),
        ...waiting,
        events: events.map(toPortalEvent),
        documents: documents.map(toPortalDocument),
        hearings: hearings.map(toPortalHearing),
      };
    },
  };
}

export type PortalService = ReturnType<typeof createPortalService>;
