/** The first screen for Lawyers and Staff, and the Admin's counts (M11). */
import type { AdminDashboard, WorkDashboard } from '@casebridge/shared';
import mongoose from 'mongoose';
import { addDaysToDate, karachiDate, toUtc } from '../../lib/time.js';
import { ConsultationModel } from '../bookings/model.js';
import type { CaseActor } from '../cases/access.js';
import { userNames } from '../cases/dto.js';
import { CaseModel } from '../cases/model.js';
import { DocumentRequestModel, type DocumentRequestRecord } from '../checklists/model.js';
import { EnquiryModel } from '../enquiries/model.js';
import { HearingModel } from '../hearings/model.js';
import { toTasks } from '../tasks/dto.js';
import { TaskModel } from '../tasks/model.js';
import { dueFilter, reachableCaseIds } from '../tasks/queries.js';

/** How many of each list the page shows; the total says how many there are. */
const FEW = 5;
/** Today's hearings are the day's work, so show more of them. */
const A_DAY = 20;

export async function workDashboard(actor: CaseActor, now = new Date()): Promise<WorkDashboard> {
  const caseIds = await reachableCaseIds(actor);
  const inScope = () => mongoose.trusted({ $in: caseIds });
  const today = karachiDate(now);

  const hearings = {
    caseId: inScope(),
    date: today,
    status: mongoose.trusted({ $ne: 'cancelled' as const }),
  };
  const consultations = {
    status: 'confirmed' as const,
    start: mongoose.trusted({ $gte: now }),
    ...(actor.role === 'lawyer' && { lawyerId: actor.id }),
  };
  const overdue = { caseId: inScope(), ...dueFilter({ due: 'overdue', status: 'open' }, now) };
  const enquiries = { status: 'new' as const };

  const [todays, todaysTotal, booked, bookedTotal, tasks, tasksTotal, requests, asked, askedTotal] =
    await Promise.all([
      HearingModel.find(hearings).sort({ startsAt: 1, _id: 1 }).limit(A_DAY).lean(),
      HearingModel.countDocuments(hearings),
      ConsultationModel.find(consultations).sort({ start: 1 }).limit(FEW).lean(),
      ConsultationModel.countDocuments(consultations),
      TaskModel.find(overdue).sort({ dueDate: 1, rank: 1 }).limit(FEW).lean(),
      TaskModel.countDocuments(overdue),
      DocumentRequestModel.find({
        caseId: inScope(),
        'items.status': 'submitted',
      }).lean<(DocumentRequestRecord & { caseId: unknown })[]>(),
      EnquiryModel.find(enquiries).sort({ createdAt: -1 }).limit(FEW).lean(),
      EnquiryModel.countDocuments(enquiries),
    ]);

  // The longest waiting first.
  const waiting = requests
    .flatMap((request) =>
      request.items
        .filter((item) => item.status === 'submitted' && !item.withdrawnAt)
        .map((item) => ({ request, item, at: item.submittedAt ?? request.createdAt })),
    )
    .sort((a, b) => a.at.getTime() - b.at.getTime());

  const cases = await CaseModel.find(
    {
      _id: mongoose.trusted({
        $in: [...todays.map((h) => h.caseId), ...waiting.map((w) => w.request.caseId)],
      }),
    },
    { caseNumber: 1, title: 1 },
  ).lean();
  const byId = new Map(cases.map((c) => [c._id.toString(), c]));
  const about = (id: unknown) => ({
    caseId: String(id),
    caseNumber: byId.get(String(id))?.caseNumber ?? '',
    caseTitle: byId.get(String(id))?.title ?? '',
  });
  const lawyers = await userNames(booked.map((b) => b.lawyerId));

  return {
    todaysHearings: {
      total: todaysTotal,
      items: todays.map((h) => ({
        id: h._id.toString(),
        ...about(h.caseId),
        time: h.time ?? null,
        court: h.court ?? null,
        purpose: h.purpose,
      })),
    },
    consultations: {
      total: bookedTotal,
      items: booked.map((b) => ({
        id: b._id.toString(),
        start: b.start.toISOString(),
        name: b.visitor?.name ?? '',
        lawyerName: lawyers.get(b.lawyerId.toString()) ?? '',
      })),
    },
    overdueTasks: { total: tasksTotal, items: await toTasks(tasks, now) },
    documentsToReview: {
      total: waiting.length,
      items: waiting.slice(0, FEW).map(({ request, item, at }) => ({
        itemId: item._id.toString(),
        ...about(request.caseId),
        label: item.label,
        submittedAt: at.toISOString(),
      })),
    },
    newEnquiries: {
      total: askedTotal,
      items: asked.map((e) => ({
        id: e._id.toString(),
        name: e.name,
        type: e.type,
        createdAt: e.createdAt.toISOString(),
      })),
    },
  };
}

export async function adminDashboard(now = new Date()): Promise<AdminDashboard> {
  const first = `${karachiDate(now).slice(0, 7)}-01`;
  // 31 days on is always in the next month, whose first day ends this one.
  const next = `${addDaysToDate(first, 31).slice(0, 7)}-01`;
  const [openCases, consultationsThisMonth, newEnquiries] = await Promise.all([
    CaseModel.countDocuments({ status: 'open', isActive: mongoose.trusted({ $ne: false }) }),
    ConsultationModel.countDocuments({
      status: 'confirmed' as const,
      start: mongoose.trusted({ $gte: toUtc(first, '00:00'), $lt: toUtc(next, '00:00') }),
    }),
    EnquiryModel.countDocuments({ status: 'new' }),
  ]);
  return { openCases, consultationsThisMonth, newEnquiries };
}
