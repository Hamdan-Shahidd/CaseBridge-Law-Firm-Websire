import { DOCUMENT_FOLDERS, DOCUMENT_VISIBILITIES } from '@casebridge/shared';
import { model, Schema, type InferSchemaType } from 'mongoose';

/** One version of a case document. Versions share `groupId`. Files themselves are in storage. */
const caseDocumentSchema = new Schema(
  {
    caseId: { type: Schema.Types.ObjectId, ref: 'Case', required: true },
    groupId: { type: Schema.Types.ObjectId, required: true },
    version: { type: Number, required: true },
    isCurrent: { type: Boolean, required: true },
    folder: { type: String, enum: DOCUMENT_FOLDERS, required: true },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    sha256: { type: String, required: true },
    storageKey: { type: String, required: true, unique: true },
    visibility: { type: String, enum: DOCUMENT_VISIBILITIES, default: 'internal', required: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    isActive: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);

caseDocumentSchema.index({ groupId: 1, version: 1 }, { unique: true });
// A document has one current version, whatever happens in the code.
caseDocumentSchema.index(
  { groupId: 1 },
  { unique: true, partialFilterExpression: { isCurrent: true }, name: 'one_current_version' },
);
caseDocumentSchema.index({ caseId: 1, isCurrent: 1, folder: 1, createdAt: -1 });

export type CaseDocument = InferSchemaType<typeof caseDocumentSchema>;

export const CaseDocumentModel = model('CaseDocument', caseDocumentSchema, 'documents');
