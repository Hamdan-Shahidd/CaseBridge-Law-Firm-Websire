import { model, Schema, type InferSchemaType } from 'mongoose';

export const LINK_PURPOSES = ['invite', 'reset'] as const;

export type LinkPurpose = (typeof LINK_PURPOSES)[number];

/** A one-time link token for accepting an invite or resetting a password. */
const linkTokenSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    purpose: { type: String, enum: LINK_PURPOSES, required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

linkTokenSchema.index({ userId: 1, purpose: 1 });
linkTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 7 * 24 * 60 * 60 });

export type LinkToken = InferSchemaType<typeof linkTokenSchema>;

export const LinkTokenModel = model('LinkToken', linkTokenSchema, 'authTokens');
