import { ROLES } from '@casebridge/shared';
import { model, Schema, type InferSchemaType, type Types } from 'mongoose';

/** A file sent with a message. It lives in storage, apart from the case's documents. */
const attachmentSchema = new Schema({
  fileName: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
  sha256: { type: String, required: true },
  storageKey: { type: String, required: true },
});

/** One message in a case's thread, seen by the case's clients and the firm. Never deleted. */
const messageSchema = new Schema(
  {
    caseId: { type: Schema.Types.ObjectId, ref: 'Case', required: true },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    senderRole: { type: String, enum: ROLES, required: true },
    body: { type: String, default: '' },
    attachments: { type: [attachmentSchema], default: [] },
    /** Everyone besides the sender who has opened the thread since it arrived. */
    readBy: { type: [Schema.Types.ObjectId], default: [] },
  },
  { timestamps: true },
);

messageSchema.index({ caseId: 1, createdAt: -1 });

export type MessageRecord = Omit<InferSchemaType<typeof messageSchema>, 'attachments'> & {
  _id: Types.ObjectId;
  createdAt: Date;
  attachments: (InferSchemaType<typeof attachmentSchema> & { _id: Types.ObjectId })[];
};

export const MessageModel = model('Message', messageSchema);
