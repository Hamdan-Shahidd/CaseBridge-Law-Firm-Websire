import { CLIENT_KINDS } from '@casebridge/shared';
import { model, Schema, type InferSchemaType } from 'mongoose';

/** A person or business the firm acts for. Their sign-in account is the linked user. */
const clientSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    kind: { type: String, enum: CLIENT_KINDS, default: 'person', required: true },
    name: { type: String, required: true },
    /** Other spellings, searched by the conflict check. */
    aliases: { type: [String], default: [] },
    email: { type: String, required: true },
    phone: { type: String, default: null },
    isActive: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);

clientSchema.index({ name: 1 });

export type Client = InferSchemaType<typeof clientSchema>;

export const ClientModel = model('Client', clientSchema);
