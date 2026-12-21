import { model, Schema, type InferSchemaType } from 'mongoose';

export const AUTOMATION_EVENT_TYPES = [
  'enquiry.created',
  'enquiry.whatsapp',
  'consultation.requested',
] as const;
export type AutomationEventType = (typeof AUTOMATION_EVENT_TYPES)[number];

/**
 * One thing n8n has been told about. It holds no personal data: only which record the event is
 * for. n8n asks for the details over the authenticated API when it starts work.
 */
const automationEventSchema = new Schema(
  {
    type: { type: String, enum: AUTOMATION_EVENT_TYPES, required: true },
    refId: { type: Schema.Types.ObjectId, required: true },
    /** pending: not yet accepted by n8n · delivered: n8n has it · claimed: n8n is working on it. */
    status: {
      type: String,
      enum: ['pending', 'delivered', 'claimed', 'done', 'failed'],
      default: 'pending',
      required: true,
    },
    attempts: { type: Number, default: 0, required: true },
    nextAttemptAt: { type: Date, default: () => new Date() },
    claimedAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    doneAt: { type: Date, default: null },
    lastError: { type: String, default: null },
  },
  { timestamps: true },
);

// One event per record and kind: a record cannot start the same workflow twice.
automationEventSchema.index({ type: 1, refId: 1 }, { unique: true });
automationEventSchema.index({ status: 1, nextAttemptAt: 1 });
// Kept for a month, long enough to see what happened, then gone.
automationEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

export type AutomationEvent = InferSchemaType<typeof automationEventSchema>;

export const AutomationEventModel = model('AutomationEvent', automationEventSchema);
