import { TASK_PRIORITIES, TASK_STATUSES } from '@casebridge/shared';
import { model, Schema, type InferSchemaType, type Types } from 'mongoose';

/** Work to be done on a case. Cancelled, never deleted. */
const taskSchema = new Schema(
  {
    caseId: { type: Schema.Types.ObjectId, ref: 'Case', required: true },
    title: { type: String, required: true },
    assigneeId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    /** A day in Pakistan, "YYYY-MM-DD", so it sorts and compares as text. */
    dueDate: { type: String, required: true },
    priority: { type: String, enum: TASK_PRIORITIES, default: 'normal', required: true },
    /** 0 is high: the order of urgency, for sorting. */
    rank: { type: Number, required: true },
    status: { type: String, enum: TASK_STATUSES, default: 'todo', required: true },
    completedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

taskSchema.index({ assigneeId: 1, status: 1, dueDate: 1 });
taskSchema.index({ caseId: 1, dueDate: 1 });
taskSchema.index({ status: 1, dueDate: 1 });

export type TaskRecord = InferSchemaType<typeof taskSchema> & { _id: Types.ObjectId };

export const TaskModel = model('Task', taskSchema);
