/** Tasks on a case (M8). */
import { z } from 'zod';
import { dateSchema } from './booking.js';
import { objectIdSchema, paginationQuerySchema, VALIDATION } from './common.js';

export const TASK_PRIORITIES = ['high', 'normal', 'low'] as const;
/** cancelled: no longer wanted. Tasks are never deleted. */
export const TASK_STATUSES = ['todo', 'in_progress', 'done', 'cancelled'] as const;
/** Still to be finished, so it can be overdue. */
export const OPEN_TASK_STATUSES = ['todo', 'in_progress'] as const;

export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_ERRORS = {
  /** A Lawyer can only be given tasks on cases they are assigned to. */
  assignee: 'TASK_ASSIGNEE_NO_ACCESS',
} as const;

const title = z
  .string()
  .trim()
  .min(1, { message: VALIDATION.required })
  .max(200, { message: VALIDATION.tooLong });

export const createTaskSchema = z.object({
  title,
  assigneeId: objectIdSchema,
  /** A day in Pakistan. */
  dueDate: dateSchema,
  priority: z.enum(TASK_PRIORITIES).default('normal'),
});

export const updateTaskSchema = z
  .object({
    title,
    assigneeId: objectIdSchema,
    dueDate: dateSchema,
    priority: z.enum(TASK_PRIORITIES),
    status: z.enum(TASK_STATUSES),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: VALIDATION.nothingToUpdate });

/**
 * week: due by this Sunday, including what is already overdue, so nothing urgent is left out.
 * overdue and today are open tasks only.
 */
export const TASK_DUE_FILTERS = ['all', 'overdue', 'today', 'week'] as const;

export const listTasksQuerySchema = paginationQuerySchema.extend({
  /** Only my own. */
  mine: z.stringbool().default(false),
  assigneeId: objectIdSchema.optional(),
  caseId: objectIdSchema.optional(),
  due: z.enum(TASK_DUE_FILTERS).default('all'),
  status: z.enum(['open', 'all', ...TASK_STATUSES]).default('open'),
});

export const taskSchema = z.object({
  id: z.string(),
  caseId: z.string(),
  caseNumber: z.string(),
  caseTitle: z.string(),
  title: z.string(),
  assigneeId: z.string(),
  assigneeName: z.string(),
  dueDate: z.string(),
  priority: z.enum(TASK_PRIORITIES),
  status: z.enum(TASK_STATUSES),
  /** Open, and its day has passed in Pakistan. */
  overdue: z.boolean(),
  completedAt: z.string().nullable(),
});

export const taskResponseSchema = z.object({ task: taskSchema });

/** Who a task on a case may be given to. */
export const assigneesSchema = z.object({
  people: z.array(z.object({ id: z.string(), name: z.string() })),
});

export type CreateTask = z.output<typeof createTaskSchema>;
export type CreateTaskInput = z.input<typeof createTaskSchema>;
export type UpdateTask = z.output<typeof updateTaskSchema>;
export type ListTasksQuery = z.output<typeof listTasksQuerySchema>;
export type Task = z.infer<typeof taskSchema>;
