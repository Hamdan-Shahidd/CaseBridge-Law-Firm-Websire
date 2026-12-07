/** Tasks: listing, giving and changing them. The assignee is emailed in the same transaction. */
import {
  TASK_ERRORS,
  type CreateTask,
  type ListTasksQuery,
  type Paginated,
  type Task,
  type UpdateTask,
} from '@casebridge/shared';
import mongoose, { type ClientSession, type Types } from 'mongoose';
import type { Env } from '../../config/env.js';
import { formatCalendarDay } from '../../lib/time.js';
import { emailWords } from '../notify/words.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import { loadCase, type CaseActor, type StoredCase } from '../cases/access.js';
import { recordCase } from '../cases/record.js';
import type { Notifier } from '../notify/notifier.js';
import { UserModel } from '../users/model.js';
import { isOpen, toTasks } from './dto.js';
import { TaskModel, type TaskRecord } from './model.js';
import { dueFilter, reachableCaseIds } from './queries.js';

const RANK = { high: 0, normal: 1, low: 2 } as const;

const notFound = () => new AppError(404, 'NOT_FOUND', 'Task not found.');

function record(actor: CaseActor, action: string, id: unknown, meta: Record<string, unknown>) {
  return audit({
    action,
    entity: 'task',
    userId: actor.id,
    entityId: id as string,
    ip: actor.ip,
    meta,
  });
}

/** The account, if it may be given tasks on this case: Lawyers only on cases they are on. */
async function checkAssignee(owner: StoredCase, userId: string) {
  const user = await UserModel.findOne({ _id: userId, isActive: true }).lean();
  const allowed =
    user &&
    (user.role === 'admin' ||
      user.role === 'staff' ||
      (user.role === 'lawyer' && owner.lawyerIds.some((id) => id.toString() === userId)));
  if (!allowed) {
    throw new AppError(400, TASK_ERRORS.assignee, 'This person cannot be given tasks here.');
  }
}

export function createTaskService(deps: { env: Env; notifier: Notifier }) {
  const { env, notifier } = deps;

  async function queueAssigned(
    owner: StoredCase,
    task: TaskRecord,
    actor: CaseActor,
    session: ClientSession,
  ): Promise<Types.ObjectId> {
    const [assignee, author] = await Promise.all([
      UserModel.findById(task.assigneeId).session(session).lean(),
      UserModel.findById(actor.id).session(session).lean(),
    ]);
    if (!assignee) throw notFound();
    return notifier.queue(
      {
        to: assignee.email,
        userId: assignee._id,
        templateKey: 'task-assigned',
        language: assignee.language,
        link: '/app/tasks',
        data: {
          name: assignee.name,
          assignedBy: author?.name ?? '',
          task: task.title,
          caseNumber: owner.caseNumber,
          caseTitle: owner.title,
          due: formatCalendarDay(task.dueDate, assignee.language),
          priority: emailWords(assignee.language).priority[task.priority],
          taskLink: `${env.APP_URL}/app/tasks`,
        },
      },
      session,
    );
  }

  async function dtoOf(id: Types.ObjectId): Promise<Task> {
    const stored = await TaskModel.findById(id).lean();
    const [task] = await toTasks(stored ? [stored] : []);
    if (!task) throw notFound();
    return task;
  }

  return {
    async list(query: ListTasksQuery, actor: CaseActor): Promise<Paginated<Task>> {
      const { page, limit, mine, assigneeId, caseId } = query;
      let cases: Types.ObjectId[];
      if (caseId) {
        const owner = await loadCase(caseId, actor);
        await recordCase(actor, 'case.tasks.view', owner._id);
        cases = [owner._id];
      } else {
        cases = await reachableCaseIds(actor);
      }
      const assignee = mine ? actor.id : assigneeId;
      const filter = {
        caseId: mongoose.trusted({ $in: cases }),
        ...(assignee && { assigneeId: assignee }),
        ...dueFilter(query),
      };
      const [records, total] = await Promise.all([
        TaskModel.find(filter)
          .sort({ dueDate: 1, rank: 1, _id: 1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        TaskModel.countDocuments(filter),
      ]);
      return { items: await toTasks(records), page, limit, total };
    },

    /** The people a task on this case may be given to. */
    async assignees(caseId: string, actor: CaseActor) {
      const owner = await loadCase(caseId, actor);
      const users = await UserModel.find(
        {
          isActive: true,
          $or: [
            { role: mongoose.trusted({ $in: ['admin', 'staff'] }) },
            { role: 'lawyer', _id: mongoose.trusted({ $in: owner.lawyerIds }) },
          ],
        },
        { name: 1 },
      )
        .sort({ name: 1 })
        .lean();
      return users.map((user) => ({ id: user._id.toString(), name: user.name }));
    },

    async create(caseId: string, input: CreateTask, actor: CaseActor): Promise<Task> {
      const owner = await loadCase(caseId, actor, { write: true });
      await checkAssignee(owner, input.assigneeId);
      const emails: Types.ObjectId[] = [];
      const id = await mongoose.connection.transaction(async (session) => {
        // The transaction may be retried, and a retry starts again.
        emails.length = 0;
        const task = new TaskModel({
          ...input,
          rank: RANK[input.priority],
          caseId: owner._id,
          createdBy: actor.id,
        });
        await task.save({ session });
        emails.push(await queueAssigned(owner, task.toObject(), actor, session));
        return task._id;
      });
      notifier.flush(emails);
      await record(actor, 'task.create', id, { caseId });
      return dtoOf(id);
    },

    async update(taskId: string, changes: UpdateTask, actor: CaseActor): Promise<Task> {
      const task = await TaskModel.findById(taskId).lean();
      if (!task) throw notFound();
      const owner = await loadCase(task.caseId, actor, { write: true });
      const moved =
        changes.assigneeId !== undefined && changes.assigneeId !== task.assigneeId.toString();
      if (moved) await checkAssignee(owner, changes.assigneeId as string);

      const set: Record<string, unknown> = { ...changes };
      if (changes.priority) set.rank = RANK[changes.priority];
      if (changes.status && changes.status !== task.status) {
        set.completedAt = changes.status === 'done' ? new Date() : null;
      }
      const emails: Types.ObjectId[] = [];
      await mongoose.connection.transaction(async (session) => {
        emails.length = 0;
        const updated = await TaskModel.findOneAndUpdate(
          { _id: task._id },
          { $set: set },
          { session, returnDocument: 'after' },
        ).lean();
        if (!updated) throw notFound();
        if (moved && isOpen(updated.status)) {
          emails.push(await queueAssigned(owner, updated, actor, session));
        }
      });
      notifier.flush(emails);
      await record(actor, 'task.update', task._id, {
        caseId: owner._id.toString(),
        fields: Object.keys(changes),
      });
      return dtoOf(task._id);
    },
  };
}

export type TaskService = ReturnType<typeof createTaskService>;
