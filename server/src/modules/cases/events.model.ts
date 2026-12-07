import { CASE_EVENT_TYPES } from '@casebridge/shared';
import { model, Schema, type InferSchemaType } from 'mongoose';

/** What a hearing entry is about, so the app can word it in any language. */
const aboutHearingSchema = new Schema(
  {
    hearingId: { type: Schema.Types.ObjectId, ref: 'Hearing', required: true },
    date: { type: String, required: true },
    time: { type: String, default: null },
    court: { type: String, default: null },
    previousDate: { type: String, default: null },
    previousTime: { type: String, default: null },
  },
  { _id: false },
);

/** One entry on a case's timeline. Never deleted: manual ones can be hidden. */
const caseEventSchema = new Schema(
  {
    caseId: { type: Schema.Types.ObjectId, ref: 'Case', required: true },
    type: { type: String, enum: CASE_EVENT_TYPES, required: true },
    /** Typed text for manual events; a status or file name for some system ones. */
    title: { type: String, default: '' },
    date: { type: Date, required: true },
    visibleToClient: { type: Boolean, default: false, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    /** The document (all its versions) a sharing event is about. */
    documentGroupId: { type: Schema.Types.ObjectId, default: null },
    hearing: { type: aboutHearingSchema, default: null },
    isActive: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);

caseEventSchema.index({ caseId: 1, date: -1, createdAt: -1 });
caseEventSchema.index({ documentGroupId: 1 });

export type CaseEvent = InferSchemaType<typeof caseEventSchema>;

export const CaseEventModel = model('CaseEvent', caseEventSchema, 'caseEvents');
