import { HEARING_STATUSES } from '@casebridge/shared';
import { model, Schema, type InferSchemaType, type Types } from 'mongoose';

/** One move of a hearing. Entries are only ever added. */
const changeSchema = new Schema(
  {
    oldDate: { type: String, required: true },
    oldTime: { type: String, default: null },
    newDate: { type: String, required: true },
    newTime: { type: String, default: null },
    /** Internal: never sent to a client. */
    reason: { type: String, required: true },
    changedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    changedAt: { type: Date, required: true },
  },
  { _id: false },
);

/** A court date. Cancelled rather than deleted. */
const hearingSchema = new Schema(
  {
    caseId: { type: Schema.Types.ObjectId, ref: 'Case', required: true },
    /** The date and time in Pakistan; `time` is null when the court has not fixed one. */
    date: { type: String, required: true },
    time: { type: String, default: null },
    /** The same moment in UTC (the start of the day without a time), for ordering. */
    startsAt: { type: Date, required: true },
    court: { type: String, default: null },
    /** The court in lower case, so the calendar's filter ignores capitals. */
    courtKey: { type: String, default: null },
    purpose: { type: String, required: true },
    outcome: { type: String, default: null },
    status: { type: String, enum: HEARING_STATUSES, default: 'scheduled', required: true },
    cancelReason: { type: String, default: null },
    history: { type: [changeSchema], default: [] },
    sequence: { type: Number, default: 0, required: true },
    /** When the day-before reminder is due; null if none is to be sent. */
    reminderDueAt: { type: Date, default: null },
    reminderSentAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

hearingSchema.index({ startsAt: 1 });
hearingSchema.index({ caseId: 1, startsAt: 1 });
hearingSchema.index({ courtKey: 1, startsAt: 1 });
hearingSchema.index({ status: 1, reminderDueAt: 1 });

export type Hearing = InferSchemaType<typeof hearingSchema>;
export type StoredHearing = Hearing & { _id: Types.ObjectId };

export const HearingModel = model('Hearing', hearingSchema);
