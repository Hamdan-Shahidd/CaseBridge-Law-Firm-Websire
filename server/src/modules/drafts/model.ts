import { DRAFT_AI_TEXT, DRAFT_STATUSES, DRAFT_TEMPLATES } from '@casebridge/shared';
import { model, Schema, type InferSchemaType } from 'mongoose';

/**
 * A first draft of a case document, written by the AI service from a template and edited by a
 * Lawyer. `needs_review` until a Lawyer approves it; any edit clears the approval. Deactivated,
 * never deleted.
 */
const draftSchema = new Schema(
  {
    caseId: { type: Schema.Types.ObjectId, ref: 'Case', required: true },
    template: { type: String, enum: DRAFT_TEMPLATES, required: true },
    title: { type: String, required: true },
    /** Tiptap JSON. The API validates it before saving. */
    content: { type: Schema.Types.Mixed, required: true },
    status: { type: String, enum: DRAFT_STATUSES, default: 'needs_review', required: true },
    aiText: { type: String, enum: DRAFT_AI_TEXT, required: true },
    placeholders: { type: Number, default: 0, required: true },
    provider: { type: String, default: null },
    model: { type: String, default: null },
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    /** The client-visible document made from this draft, once shared. */
    sharedDocumentId: { type: Schema.Types.ObjectId, ref: 'CaseDocument', default: null },
    isActive: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);

draftSchema.index({ caseId: 1, isActive: 1, createdAt: -1 });

export type Draft = InferSchemaType<typeof draftSchema>;

export const DraftModel = model('Draft', draftSchema);
