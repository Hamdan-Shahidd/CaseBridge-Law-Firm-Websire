import { DELIVERY_STATUSES } from '@casebridge/shared';
import { model, Schema, type InferSchemaType } from 'mongoose';

const attachmentSchema = new Schema(
  {
    filename: { type: String, required: true },
    contentType: { type: String, required: true },
    content: { type: String, required: true },
  },
  { _id: false },
);

/** The email outbox and delivery log. The in-app bell (M9) reads from here too. */
const notificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    type: { type: String, required: true },
    channel: { type: String, enum: ['email'], default: 'email', required: true },
    to: { type: String, required: true },
    subject: { type: String, required: true },
    text: { type: String, required: true },
    /** Kept with the email, so a retry sends the same files. */
    attachments: { type: [attachmentSchema], default: [] },
    deliveryStatus: { type: String, enum: DELIVERY_STATUSES, default: 'pending', required: true },
    attempts: { type: Number, default: 0, required: true },
    nextAttemptAt: { type: Date, default: () => new Date() },
    claimedAt: { type: Date, default: null },
    lastError: { type: String, default: null },
    sentAt: { type: Date, default: null },
    readAt: { type: Date, default: null },
    /** Shown in the recipient's bell, where `link` is the page it opens. */
    inApp: { type: Boolean, default: false, required: true },
    link: { type: String, default: null },
  },
  { timestamps: true },
);

notificationSchema.index({ deliveryStatus: 1, nextAttemptAt: 1 });
notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, inApp: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ createdAt: -1 });

export type Notification = InferSchemaType<typeof notificationSchema>;

export const NotificationModel = model('Notification', notificationSchema);

const localizedText = { en: { type: String, required: true }, ur: { type: String } };

/** Email templates the Admin can edit (M9). Missing ones fall back to the defaults in code. */
const emailTemplateSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    subject: localizedText,
    body: localizedText,
  },
  { timestamps: true },
);

export const EmailTemplateModel = model('EmailTemplate', emailTemplateSchema, 'emailTemplates');
