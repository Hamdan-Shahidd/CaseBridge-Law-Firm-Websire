import { OPEN_TASK_STATUSES, type Task } from '@casebridge/shared';
import mongoose from 'mongoose';
import { karachiDate } from '../../lib/time.js';
import { userNames } from '../cases/dto.js';
import { CaseModel } from '../cases/model.js';
import type { TaskRecord } from './model.js';

export const isOpen = (status: string) =>
  (OPEN_TASK_STATUSES as readonly string[]).includes(status);

export async function toTasks(records: TaskRecord[], now = new Date()): Promise<Task[]> {
  const [names, cases] = await Promise.all([
    userNames(records.map((record) => record.assigneeId)),
    CaseModel.find(
      { _id: mongoose.trusted({ $in: records.map((record) => record.caseId) }) },
      { caseNumber: 1, title: 1 },
    ).lean(),
  ]);
  const byId = new Map(cases.map((record) => [record._id.toString(), record]));
  const today = karachiDate(now);

  return records.map((record) => ({
    id: record._id.toString(),
    caseId: record.caseId.toString(),
    caseNumber: byId.get(record.caseId.toString())?.caseNumber ?? '',
    caseTitle: byId.get(record.caseId.toString())?.title ?? '',
    title: record.title,
    assigneeId: record.assigneeId.toString(),
    assigneeName: names.get(record.assigneeId.toString()) ?? '',
    dueDate: record.dueDate,
    priority: record.priority,
    status: record.status,
    overdue: isOpen(record.status) && record.dueDate < today,
    completedAt: record.completedAt?.toISOString() ?? null,
  }));
}
