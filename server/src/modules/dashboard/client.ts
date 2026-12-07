/** The client's first screen: client-safe values only, picked field by field. */
import type { ClientDashboard } from '@casebridge/shared';
import mongoose from 'mongoose';
import { karachiDate } from '../../lib/time.js';
import { caseScope, clientIdsOf, type CaseActor } from '../cases/access.js';
import { CaseModel } from '../cases/model.js';
import { countItems } from '../checklists/dto.js';
import { DocumentRequestModel, type DocumentRequestRecord } from '../checklists/model.js';
import { HearingModel } from '../hearings/model.js';
import { countUnread } from '../messages/queries.js';
import { toPortalHearing } from '../portal/dto.js';

export async function clientDashboard(actor: CaseActor): Promise<ClientDashboard> {
  const cases = await CaseModel.find(await caseScope(actor), { caseNumber: 1, title: 1 }).lean();
  const ids = cases.map((c) => c._id);
  const [next, requests, unread] = await Promise.all([
    HearingModel.findOne({
      caseId: mongoose.trusted({ $in: ids }),
      status: 'scheduled',
      date: mongoose.trusted({ $gte: karachiDate(new Date()) }),
    })
      .sort({ startsAt: 1, _id: 1 })
      .lean(),
    DocumentRequestModel.find(
      {
        caseId: mongoose.trusted({ $in: ids }),
        clientId: mongoose.trusted({ $in: await clientIdsOf(actor.id) }),
      },
      { caseId: 1, items: 1 },
    ).lean<(Pick<DocumentRequestRecord, 'items'> & { caseId: unknown })[]>(),
    Promise.all(cases.map((c) => countUnread(c._id, actor.id))),
  ]);

  const about = (record: (typeof cases)[number]) => ({
    caseId: record._id.toString(),
    caseNumber: record.caseNumber,
    caseTitle: record.title,
  });
  const needed = cases.flatMap((record) => {
    const items = requests
      .filter((r) => String(r.caseId) === record._id.toString())
      .flatMap((r) => r.items);
    const count = countItems(items).needed;
    return count > 0 ? [{ ...about(record), needed: count }] : [];
  });
  const waiting = cases.flatMap((record, index) => {
    const count = unread[index] ?? 0;
    return count > 0 ? [{ ...about(record), unread: count }] : [];
  });
  const nextCase = next && cases.find((c) => c._id.equals(next.caseId));
  const sum = (numbers: number[]) => numbers.reduce((total, n) => total + n, 0);

  return {
    nextHearing: next && nextCase ? { ...toPortalHearing(next), ...about(nextCase) } : null,
    outstandingDocuments: { total: sum(needed.map((n) => n.needed)), items: needed },
    unreadMessages: { total: sum(waiting.map((w) => w.unread)), items: waiting },
  };
}
