import { model, Schema, type InferSchemaType } from 'mongoose';

const auditLogSchema = new Schema({
  /** Who acted. Empty for anonymous attempts, such as a login for an unknown email. */
  userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  action: { type: String, required: true },
  entity: { type: String, required: true },
  entityId: { type: Schema.Types.ObjectId, default: null },
  ip: { type: String, default: null },
  at: { type: Date, required: true, default: () => new Date() },
  meta: { type: Schema.Types.Mixed, default: undefined },
});

auditLogSchema.index({ at: -1 });
auditLogSchema.index({ userId: 1, at: -1 });
auditLogSchema.index({ entity: 1, entityId: 1, at: -1 });
auditLogSchema.index({ action: 1, at: -1 });

const appendOnly = () => {
  throw new Error('auditLogs is append-only: entries cannot be changed or deleted');
};

// Block every write except inserting a new entry.
auditLogSchema.pre(
  [
    'updateOne',
    'updateMany',
    'findOneAndUpdate',
    'replaceOne',
    'findOneAndReplace',
    'deleteOne',
    'deleteMany',
    'findOneAndDelete',
  ],
  appendOnly,
);
auditLogSchema.pre('deleteOne', { document: true, query: false }, appendOnly);
auditLogSchema.pre('save', function blockChanges() {
  if (!this.isNew) appendOnly();
});

export type AuditLog = InferSchemaType<typeof auditLogSchema>;

export const AuditLogModel = model('AuditLog', auditLogSchema, 'auditLogs');
