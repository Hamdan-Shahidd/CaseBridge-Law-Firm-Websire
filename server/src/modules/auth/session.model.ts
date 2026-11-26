import { model, Schema, type InferSchemaType } from 'mongoose';

/**
 * One refresh token. Each refresh marks the token used and adds a new one to the same family;
 * a family is everything since one login.
 */
const sessionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    familyId: { type: String, required: true },
    tokenHash: { type: String, required: true, unique: true },
    /** The user's sessionVersion at login; a change ends the family. */
    sessionVersion: { type: Number, required: true },
    expiresAt: { type: Date, required: true },
    familyExpiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    ip: { type: String, default: null },
    userAgent: { type: String, default: null },
  },
  { timestamps: true },
);

sessionSchema.index({ familyId: 1 });
sessionSchema.index({ userId: 1 });
// Removed a day after the family ends; kept that long to investigate token reuse.
sessionSchema.index({ familyExpiresAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

export type Session = InferSchemaType<typeof sessionSchema>;

export const SessionModel = model('Session', sessionSchema, 'authSessions');
