/** The case record: the list, one case, changes, assignment and deactivation. */
import type {
  AssignLawyers,
  CaseDetail,
  CaseFilters,
  CaseSummary,
  ListCasesQuery,
  Paginated,
  UpdateCase,
} from '@casebridge/shared';
import mongoose from 'mongoose';
import { escapeRegex } from '../../lib/escape-regex.js';
import { AppError } from '../../middleware/errors.js';
import { ClientModel } from '../clients/model.js';
import { UserModel } from '../users/model.js';
import { caseScope, loadCase, type CaseActor, type StoredCase } from './access.js';
import { clientNames, namesForCases, toDetail, toSummary, userNames } from './dto.js';
import { CaseModel } from './model.js';
import { recordCase } from './record.js';
import { recordEvent } from './timeline.service.js';

/** The conditions the list's filters add, on top of what the person may see. */
async function filtersFor(query: ListCasesQuery) {
  const { status, court, lawyerId, clientId, q } = query;
  const conditions: object[] = [];
  if (status) conditions.push({ status });
  if (court) conditions.push({ court: new RegExp(`^${escapeRegex(court)}$`, 'i') });
  if (lawyerId) conditions.push({ lawyerIds: lawyerId });
  if (clientId) conditions.push({ clientIds: clientId });
  if (q) {
    const pattern = new RegExp(escapeRegex(q), 'i');
    const named = await ClientModel.find({ name: pattern }, { _id: 1 }).lean();
    conditions.push({
      $or: [
        { caseNumber: pattern },
        { courtCaseNumber: pattern },
        { title: pattern },
        { clientIds: mongoose.trusted({ $in: named.map((client) => client._id) }) },
      ],
    });
  }
  return conditions;
}

async function assertActiveLawyers(ids: string[]): Promise<void> {
  const found = await UserModel.countDocuments({
    _id: mongoose.trusted({ $in: ids }),
    role: 'lawyer',
    isActive: true,
  });
  if (found !== ids.length) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request', [
      { path: 'body.lawyerIds', message: 'validation.required' },
    ]);
  }
}

async function apply(id: unknown, changes: object, session?: mongoose.ClientSession) {
  const updated = await CaseModel.findByIdAndUpdate(id, changes, {
    returnDocument: 'after',
    runValidators: true,
    ...(session && { session }),
  }).lean();
  return updated as StoredCase;
}

export function createCaseService() {
  async function setActive(id: string, isActive: boolean, actor: CaseActor): Promise<CaseDetail> {
    await loadCase(id, actor);
    const updated = await apply(id, { isActive });
    await recordCase(actor, isActive ? 'case.reactivate' : 'case.deactivate', id);
    return toDetail(updated);
  }

  return {
    async list(query: ListCasesQuery, actor: CaseActor): Promise<Paginated<CaseSummary>> {
      const { page, limit } = query;
      const scope = await caseScope(actor, { deactivated: query.deactivated });
      // The scope is a condition of its own, so no filter can widen it.
      const filter = { $and: [scope, ...(await filtersFor(query))] };
      const [records, total] = await Promise.all([
        CaseModel.find(filter)
          .sort({ openedAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        CaseModel.countDocuments(filter),
      ]);
      const names = await namesForCases(records);
      return { items: records.map((r) => toSummary(r, names)), page, limit, total };
    },

    async filters(actor: CaseActor): Promise<CaseFilters> {
      const records = await CaseModel.find(await caseScope(actor), {
        court: 1,
        lawyerIds: 1,
        clientIds: 1,
      }).lean();
      const courts = new Map(
        records.flatMap((r) => (r.court ? [[r.court.toLowerCase(), r.court] as const] : [])),
      );
      const [lawyers, clients] = await Promise.all([
        // A Lawyer filtering their own cases has only themselves to choose.
        userNames(
          actor.role === 'lawyer' ? [actor.id] : records.flatMap((record) => record.lawyerIds),
        ),
        clientNames(records.flatMap((record) => record.clientIds)),
      ]);
      const sorted = (names: Map<string, string>) =>
        [...names]
          .map(([id, name]) => ({ id, name }))
          .sort((a, b) => a.name.localeCompare(b.name, 'en'));
      return {
        courts: [...courts.values()].sort((a, b) => a.localeCompare(b, 'en')),
        lawyers: sorted(lawyers),
        clients: sorted(clients),
      };
    },

    async get(id: string, actor: CaseActor): Promise<CaseDetail> {
      const record = await loadCase(id, actor);
      await recordCase(actor, 'case.view', record._id);
      return toDetail(record);
    },

    /** A change of status also goes on the timeline, which the client sees. */
    async update(id: string, changes: UpdateCase, actor: CaseActor): Promise<CaseDetail> {
      const current = await loadCase(id, actor, { write: true });
      const { status } = changes;
      let updated: StoredCase;
      if (status && status !== current.status) {
        const now = new Date();
        updated = await mongoose.connection.transaction(async (session) => {
          const saved = await apply(
            id,
            { ...changes, closedAt: status === 'closed' ? now : null },
            session,
          );
          await recordEvent(session, {
            caseId: current._id,
            type: 'status_changed',
            title: status,
            date: now,
            visibleToClient: true,
            createdBy: actor.id,
          });
          return saved;
        });
      } else {
        updated = await apply(id, changes);
      }
      await recordCase(actor, 'case.update', id, { fields: Object.keys(changes) });
      return toDetail(updated);
    },

    async assign(id: string, input: AssignLawyers, actor: CaseActor): Promise<CaseDetail> {
      await loadCase(id, actor, { write: true });
      const lawyerIds = [...new Set(input.lawyerIds)];
      await assertActiveLawyers(lawyerIds);
      const updated = await apply(id, { lawyerIds });
      await recordCase(actor, 'case.assign', id, { lawyerIds });
      return toDetail(updated);
    },

    deactivate: (id: string, actor: CaseActor) => setActive(id, false, actor),
    reactivate: (id: string, actor: CaseActor) => setActive(id, true, actor),
  };
}

export type CaseService = ReturnType<typeof createCaseService>;
