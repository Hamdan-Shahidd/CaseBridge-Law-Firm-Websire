import { CHAT_RETENTION_DAYS, CONSULTATION_MODES, GUARDRAILS } from '@casebridge/shared';
import { model, Schema, type InferSchemaType } from 'mongoose';

const slotSchema = new Schema(
  {
    slotId: { type: String, required: true },
    label: { type: String, required: true },
    lawyerName: { type: String, required: true },
    modes: [{ type: String, enum: CONSULTATION_MODES }],
  },
  { _id: false },
);

const messageSchema = new Schema(
  {
    role: { type: String, enum: ['user', 'assistant'], required: true },
    text: { type: String, required: true },
    at: { type: Date, required: true },
    /** The open times shown beside an assistant message. */
    slots: { type: [slotSchema], default: [] },
    guardrail: { type: String, enum: GUARDRAILS, default: null },
  },
  { _id: false },
);

/** A time Express offered in this conversation. Only these can be held. */
const offeredSchema = new Schema(
  {
    slotId: { type: String, required: true },
    /** What the visitor was shown. The widget gets these, never the AI service's own wording. */
    label: { type: String, required: true },
    lawyerName: { type: String, required: true },
    lawyerSlug: { type: String, required: true },
    practiceAreaSlug: { type: String, default: null },
    start: { type: Date, required: true },
    modes: [{ type: String, enum: CONSULTATION_MODES }],
  },
  { _id: false },
);

/** A held time. The token proves the hold is ours; it never leaves the server. */
const holdSchema = new Schema(
  {
    bookingId: { type: Schema.Types.ObjectId, required: true },
    holdToken: { type: String, required: true },
  },
  { _id: false },
);

const eventSchema = new Schema(
  {
    tool: { type: String, required: true },
    ok: { type: Boolean, required: true },
    ms: { type: Number, required: true },
    at: { type: Date, required: true },
  },
  { _id: false },
);

/**
 * One visitor's conversation with the chatbot, kept for staff review. It holds the words the
 * visitor typed, so it is deleted after CHAT_RETENTION_DAYS.
 */
const chatSessionSchema = new Schema(
  {
    /** Hash of the secret in the visitor's cookie, so a session id alone opens nothing. */
    visitorKeyHash: { type: String, required: true },
    messages: { type: [messageSchema], default: [] },
    events: { type: [eventSchema], default: [] },
    offeredSlots: { type: [offeredSchema], default: [] },
    hold: { type: holdSchema, default: null },
    bookingId: { type: Schema.Types.ObjectId, ref: 'Consultation', default: null },
    enquiryId: { type: Schema.Types.ObjectId, ref: 'Enquiry', default: null },
    flagged: { type: Boolean, default: false, required: true },
    inputTokens: { type: Number, default: 0, required: true },
    outputTokens: { type: Number, default: 0, required: true },
    lastMessageAt: { type: Date, required: true },
  },
  { timestamps: true },
);

chatSessionSchema.index({ flagged: 1, lastMessageAt: -1 });
// Also the expiry: sessions are deleted a set time after their last message.
chatSessionSchema.index(
  { lastMessageAt: -1 },
  { expireAfterSeconds: CHAT_RETENTION_DAYS * 86_400 },
);

export type ChatSession = InferSchemaType<typeof chatSessionSchema>;

export const ChatSessionModel = model('ChatSession', chatSessionSchema, 'chatSessions');
