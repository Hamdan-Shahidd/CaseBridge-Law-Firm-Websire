/** Reading hearings: the calendar, one case's list and what is coming next. */
import type {
  CalendarQuery,
  Hearing as HearingDto,
  HearingFilters,
  Paginated,
} from '@casebridge/shared';
import mongoose, { type QueryFilter, type Types } from 'mongoose';
import { addDaysToDate, karachiDate, toUtc } from '../../lib/time.js';
import { caseScope, loadCase, type CaseActor } from '../cases/access.js';
import { CaseModel } from '../cases/model.js';
import { UserModel } from '../users/model.js';
import { toDtos } from './dto.js';
import { HearingModel, type Hearing } from './model.js';

interface Page {
  page: number;
  limit: number;
}

async function pageOf(
  filter: object,
  direction: 1 | -1,
  { page, limit }: Page,
): Promise<Paginated<HearingDto>> {
  const [hearings, total] = await Promise.all([
    HearingModel.find(filter)
      .sort({ startsAt: direction, _id: direction })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    HearingModel.countDocuments(filter),
  ]);
  return { items: await toDtos(hearings), page, limit, total };
}

/** The scheduled hearings of a case from today on, the soonest first. */
export function upcomingHearings(caseId: Types.ObjectId, limit: number) {
  return HearingModel.find({
    caseId,
    status: 'scheduled',
    date: mongoose.trusted({ $gte: karachiDate(new Date()) }),
  })
    .sort({ startsAt: 1, _id: 1 })
    .limit(limit)
    .lean();
}

export function createHearingQueries() {
  return {
    /**
     * Held and scheduled hearings in a period, from the cases this person may see. The scope is
     * applied to the cases, so no filter can widen it.
     */
    async calendar(query: CalendarQuery, actor: CaseActor): Promise<Paginated<HearingDto>> {
      const { from, to, lawyerId, court } = query;
      const inPeriod: QueryFilter<Hearing> = {
        startsAt: mongoose.trusted({
          $gte: toUtc(from, '00:00'),
          $lt: toUtc(addDaysToDate(to, 1), '00:00'),
        }),
        status: mongoose.trusted({ $ne: 'cancelled' }),
        ...(court && { courtKey: court.toLowerCase() }),
      };
      const withHearings = await HearingModel.find(inPeriod).distinct('caseId');
      const visible = await CaseModel.find(
        {
          $and: [
            await caseScope(actor),
            { _id: mongoose.trusted({ $in: withHearings }) },
            ...(lawyerId ? [{ lawyerIds: lawyerId }] : []),
          ],
        },
        { _id: 1 },
      ).lean();
      const caseId = mongoose.trusted({ $in: visible.map((record) => record._id) });
      return pageOf({ ...inPeriod, caseId }, 1, query);
    },

    /** The courts and lawyers the calendar can be filtered by. */
    async filters(actor: CaseActor): Promise<HearingFilters> {
      const cases = await CaseModel.find(await caseScope(actor), { lawyerIds: 1 }).lean();
      const courts = await HearingModel.aggregate<{ court: string }>([
        { $match: { caseId: { $in: cases.map((r) => r._id) }, courtKey: { $ne: null } } },
        { $group: { _id: '$courtKey', court: { $first: '$court' } } },
        { $sort: { _id: 1 } },
      ]);
      // A Lawyer sees only their own cases, so there is only themselves to choose.
      const ids = actor.role === 'lawyer' ? [actor.id] : cases.flatMap((r) => r.lawyerIds);
      const lawyers = await UserModel.find(
        { _id: mongoose.trusted({ $in: ids }) },
        { name: 1 },
      ).lean();
      return {
        courts: courts.map((entry) => entry.court),
        lawyers: lawyers
          .map((lawyer) => ({ id: lawyer._id.toString(), name: lawyer.name }))
          .sort((a, b) => a.name.localeCompare(b.name, 'en')),
      };
    },

    async forCase(caseId: string, query: Page, actor: CaseActor) {
      const record = await loadCase(caseId, actor);
      return pageOf({ caseId: record._id }, -1, query);
    },
  };
}

export type HearingQueries = ReturnType<typeof createHearingQueries>;
