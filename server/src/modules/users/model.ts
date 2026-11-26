import { LANGUAGES, ROLES } from '@casebridge/shared';
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true, unique: true },
    /** Null until the user accepts their invite. */
    passwordHash: { type: String, default: null },
    role: { type: String, enum: ROLES, required: true },
    phone: { type: String, default: null },
    language: { type: String, enum: LANGUAGES, default: 'en', required: true },
    isActive: { type: Boolean, default: true, required: true },
    failedLogins: { type: Number, default: 0, required: true },
    lockUntil: { type: Date, default: null },
    /** Every access token carries this; incrementing it ends all of the user's sessions. */
    sessionVersion: { type: Number, default: 0, required: true },
    passwordChangedAt: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
    invitedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

userSchema.index({ role: 1, isActive: 1 });
userSchema.index({ createdAt: -1 });

export type User = InferSchemaType<typeof userSchema>;
export type UserDocument = HydratedDocument<User>;

export const UserModel = model('User', userSchema);
