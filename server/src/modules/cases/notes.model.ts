import { model, Schema, type InferSchemaType } from 'mongoose';

/**
 * Internal notes, kept in their own collection so that no query behind /portal can return them by
 * accident. Nothing under modules/portal may import this model.
 */
const caseNoteSchema = new Schema(
  {
    caseId: { type: Schema.Types.ObjectId, ref: 'Case', required: true },
    body: { type: String, required: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    isActive: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);

caseNoteSchema.index({ caseId: 1, createdAt: -1 });

export type CaseNote = InferSchemaType<typeof caseNoteSchema>;

export const CaseNoteModel = model('CaseNote', caseNoteSchema, 'caseNotes');
