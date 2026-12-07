import { CHECKLIST_ITEM_STATUSES } from '@casebridge/shared';
import { model, Schema, type InferSchemaType, type Types } from 'mongoose';

const itemSchema = new Schema({
  label: { type: String, required: true },
  status: { type: String, enum: CHECKLIST_ITEM_STATUSES, default: 'requested', required: true },
  /** The document the client sent: all its versions, and the version to be judged. */
  documentGroupId: { type: Schema.Types.ObjectId, default: null },
  documentId: { type: Schema.Types.ObjectId, ref: 'CaseDocument', default: null },
  rejectReason: { type: String, default: null },
  submittedAt: { type: Date, default: null },
  reviewedAt: { type: Date, default: null },
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  /** Set when the firm no longer wants it. Withdrawn items are kept but not shown. */
  withdrawnAt: { type: Date, default: null },
});

/** Documents the firm asks one of a case's clients for. Never deleted. */
const documentRequestSchema = new Schema(
  {
    caseId: { type: Schema.Types.ObjectId, ref: 'Case', required: true },
    clientId: { type: Schema.Types.ObjectId, ref: 'Client', required: true },
    /** A day in Pakistan, "YYYY-MM-DD". */
    dueDate: { type: String, default: null },
    items: { type: [itemSchema], required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

documentRequestSchema.index({ caseId: 1, createdAt: -1 });
documentRequestSchema.index({ clientId: 1, caseId: 1 });

export type ChecklistItemRecord = InferSchemaType<typeof itemSchema> & { _id: Types.ObjectId };

export type DocumentRequestRecord = Omit<InferSchemaType<typeof documentRequestSchema>, 'items'> & {
  _id: Types.ObjectId;
  createdAt: Date;
  items: ChecklistItemRecord[];
};

export const DocumentRequestModel = model(
  'DocumentRequest',
  documentRequestSchema,
  'documentRequests',
);
