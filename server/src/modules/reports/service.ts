/**
 * The firm's reports (G6): counts and sums only. Dates and months are those of Pakistan.
 */
import { CASE_STATUSES, OPEN_TASK_STATUSES, type Reports } from '@casebridge/shared';
import mongoose, { type Types } from 'mongoose';
import { addDaysToDate, karachiDate, toUtc, weekdayOf } from '../../lib/time.js';
import { TimeEntryModel } from '../billing/model.js';
import { ConsultationModel } from '../bookings/model.js';
import { CaseModel } from '../cases/model.js';
import { HearingModel } from '../hearings/model.js';
import { IntakeModel } from '../intakes/model.js';
import { PaymentModel } from '../payments/model.js';
import { TaskModel } from '../tasks/model.js';
import { UserModel } from '../users/model.js';

const WEEKS_BACK = 8;
const WEEKS_AHEAD = 4;
const MONTHS = 12;
const UPCOMING_DAYS = 14;

const active = () => ({ isActive: mongoose.trusted({ $ne: false }) });

function countBy<T>(items: T[], key: (item: T) => string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    for (const name of key(item)) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return counts;
}

async function casesByStatus(): Promise<Reports['casesByStatus']> {
  const cases = await CaseModel.find(active(), { status: 1 }).lean();
  const counts = countBy(cases, (item) => [item.status]);
  return CASE_STATUSES.map((status) => ({ status, count: counts.get(status) ?? 0 }));
}

const mondayOf = (date: string) => addDaysToDate(date, 1 - weekdayOf(date));

async function hearingsByWeek(today: string): Promise<Reports['hearingsByWeek']> {
  const first = addDaysToDate(mondayOf(today), -7 * WEEKS_BACK);
  const weeks = Array.from({ length: WEEKS_BACK + WEEKS_AHEAD + 1 }, (_, index) =>
    addDaysToDate(first, 7 * index),
  );
  const hearings = await HearingModel.find(
    {
      date: mongoose.trusted({ $gte: first, $lt: addDaysToDate(first, 7 * weeks.length) }),
      status: mongoose.trusted({ $ne: 'cancelled' }),
    },
    { date: 1 },
  ).lean();
  const counts = countBy(hearings, (hearing) => [mondayOf(hearing.date)]);
  return weeks.map((weekStart) => ({ weekStart, count: counts.get(weekStart) ?? 0 }));
}

async function workload(today: string): Promise<Reports['workload']> {
  const [lawyers, cases] = await Promise.all([
    UserModel.find({ role: 'lawyer', isActive: true }, { name: 1 }).sort({ name: 1 }).lean(),
    CaseModel.find(
      { ...active(), status: mongoose.trusted({ $ne: 'closed' }) },
      { lawyerIds: 1 },
    ).lean(),
  ]);
  const lawyersOf = new Map(cases.map((item) => [item._id.toString(), item.lawyerIds]));
  const [hearings, tasks, time] = await Promise.all([
    HearingModel.find(
      {
        caseId: mongoose.trusted({ $in: cases.map((item) => item._id) }),
        status: 'scheduled',
        date: mongoose.trusted({ $gte: today, $lte: addDaysToDate(today, UPCOMING_DAYS) }),
      },
      { caseId: 1 },
    ).lean(),
    TaskModel.find(
      { status: mongoose.trusted({ $in: [...OPEN_TASK_STATUSES] }) },
      { assigneeId: 1, dueDate: 1 },
    ).lean(),
    TimeEntryModel.find(
      { isActive: true, date: mongoose.trusted({ $gt: addDaysToDate(today, -30) }) },
      { userId: 1, minutes: 1 },
    ).lean(),
  ]);

  const ids = (list: Types.ObjectId[] | undefined) => (list ?? []).map((id) => id.toString());
  const openCases = countBy(cases, (item) => ids(item.lawyerIds));
  const upcoming = countBy(hearings, (item) => ids(lawyersOf.get(item.caseId.toString())));
  const openTasks = countBy(tasks, (task) => [task.assigneeId.toString()]);
  const overdue = countBy(
    tasks.filter((task) => task.dueDate < today),
    (task) => [task.assigneeId.toString()],
  );
  const minutes = new Map<string, number>();
  for (const entry of time) {
    const id = entry.userId.toString();
    minutes.set(id, (minutes.get(id) ?? 0) + entry.minutes);
  }

  return lawyers.map((lawyer) => {
    const id = lawyer._id.toString();
    return {
      lawyerId: id,
      name: lawyer.name,
      openCases: openCases.get(id) ?? 0,
      upcomingHearings: upcoming.get(id) ?? 0,
      openTasks: openTasks.get(id) ?? 0,
      overdueTasks: overdue.get(id) ?? 0,
      minutes: minutes.get(id) ?? 0,
    };
  });
}

/** The last twelve months as "YYYY-MM", oldest first, ending with this one. */
function lastMonths(today: string): string[] {
  const [year = 0, month = 1] = today.split('-').map(Number);
  return Array.from({ length: MONTHS }, (_, index) =>
    new Date(Date.UTC(year, month - MONTHS + index, 1)).toISOString().slice(0, 7),
  );
}

async function revenueByMonth(today: string): Promise<Reports['revenueByMonth']> {
  const months = lastMonths(today);
  const since = toUtc(`${months[0]}-01`, '00:00');
  const [paid, refunded] = await Promise.all([
    PaymentModel.find(
      { paidAt: mongoose.trusted({ $gte: since }) },
      { paidAt: 1, amount: 1, provider: 1 },
    ).lean(),
    PaymentModel.find(
      { status: 'refunded', refundedAt: mongoose.trusted({ $gte: since }) },
      { refundedAt: 1, amount: 1 },
    ).lean(),
  ]);
  const monthOf = (at: Date | null | undefined) => (at ? karachiDate(at).slice(0, 7) : '');
  return months.map((month) => {
    const received = paid.filter((payment) => monthOf(payment.paidAt) === month);
    const sum = (list: { amount: number }[]) =>
      list.reduce((total, item) => total + item.amount, 0);
    return {
      month,
      received: sum(received),
      refunded: sum(refunded.filter((payment) => monthOf(payment.refundedAt) === month)),
      demo: sum(received.filter((payment) => payment.provider === 'demo')),
    };
  });
}

async function conversion(now: Date): Promise<Reports['conversion']> {
  const since = new Date(now);
  since.setUTCFullYear(since.getUTCFullYear() - 1);
  const held = await ConsultationModel.find(
    { status: 'confirmed', start: mongoose.trusted({ $gte: since, $lte: now }) },
    { _id: 1 },
  ).lean();
  const becameCases = await IntakeModel.countDocuments({
    'source.type': 'consultation',
    'source.id': mongoose.trusted({ $in: held.map((item) => item._id) }),
    caseId: mongoose.trusted({ $ne: null }),
  });
  return { consultations: held.length, becameCases };
}

export async function buildReports(now: Date): Promise<Reports> {
  const today = karachiDate(now);
  const [cases, hearings, lawyers, revenue, converted] = await Promise.all([
    casesByStatus(),
    hearingsByWeek(today),
    workload(today),
    revenueByMonth(today),
    conversion(now),
  ]);
  return {
    casesByStatus: cases,
    hearingsByWeek: hearings,
    workload: lawyers,
    revenueByMonth: revenue,
    conversion: converted,
  };
}
