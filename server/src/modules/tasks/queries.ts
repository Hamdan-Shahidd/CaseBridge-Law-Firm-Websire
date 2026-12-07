/** Which tasks a list asks for. */
import { OPEN_TASK_STATUSES, type ListTasksQuery } from '@casebridge/shared';
import mongoose from 'mongoose';
import { addDaysToDate, karachiDate, weekdayOf } from '../../lib/time.js';
import { caseScope, type CaseActor } from '../cases/access.js';
import { CaseModel } from '../cases/model.js';

const open = () => mongoose.trusted({ $in: [...OPEN_TASK_STATUSES] });

/** The ids of the active cases this person can reach. Tasks are only as visible as their case. */
export async function reachableCaseIds(actor: CaseActor) {
  const records = await CaseModel.find(await caseScope(actor), { _id: 1 }).lean();
  return records.map((record) => record._id);
}

export function statusFilter(status: ListTasksQuery['status']) {
  if (status === 'all') return {};
  return { status: status === 'open' ? open() : status };
}

/** The tasks of a due filter, combined with the chosen status. */
export function dueFilter(query: Pick<ListTasksQuery, 'due' | 'status'>, now = new Date()) {
  const { due, status } = query;
  const today = karachiDate(now);
  if (due === 'overdue') return { status: open(), dueDate: mongoose.trusted({ $lt: today }) };
  if (due === 'today') return { ...statusFilter(status), dueDate: today };
  if (due === 'all') return statusFilter(status);

  const monday = addDaysToDate(today, 1 - weekdayOf(today));
  const sunday = addDaysToDate(monday, 6);
  const thisWeek = mongoose.trusted({ $gte: monday, $lte: sunday });
  // What is open and overdue is due now, however long ago its day was.
  const stillDue = { status: open(), dueDate: mongoose.trusted({ $lte: sunday }) };
  if (status === 'open') return stillDue;
  if (status === 'all') return { $or: [stillDue, { dueDate: thisWeek }] };
  return { status, dueDate: thisWeek };
}
