import { MESSAGE_DIRECTIONS, MESSAGE_STATUSES, WHATSAPP_STATUSES } from '@casebridge/shared';
import { model, Schema, type InferSchemaType } from 'mongoose';

/** The firm's WhatsApp number as WAHA last told us. One record per WAHA session name. */
const sessionSchema = new Schema(
  {
    _id: { type: String, required: true },
    status: { type: String, enum: WHATSAPP_STATUSES, required: true },
    phone: { type: String, default: null },
    pushName: { type: String, default: null },
    lastError: { type: String, default: null },
    /** When the status last changed, by a WAHA event or by asking. */
    statusAt: { type: Date, default: () => new Date() },
  },
  { timestamps: true },
);

export const WhatsAppSessionModel = model('WhatsAppSession', sessionSchema, 'whatsappSessions');

/** One person the firm talks to on WhatsApp. */
const conversationSchema = new Schema(
  {
    /** WAHA's chat id: 923001234567@c.us, or an @lid id that hides the number. */
    chatId: { type: String, required: true, unique: true },
    phone: { type: String, default: null },
    name: { type: String, default: null },
    lastMessageAt: { type: Date, required: true },
    lastMessage: { type: String, default: '' },
    lastDirection: { type: String, enum: MESSAGE_DIRECTIONS, required: true },
    unread: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);
conversationSchema.index({ lastMessageAt: -1 });
conversationSchema.index({ phone: 1 });

export const WhatsAppConversationModel = model(
  'WhatsAppConversation',
  conversationSchema,
  'whatsappConversations',
);

const mediaSchema = new Schema(
  {
    mimetype: { type: String, required: true },
    filename: { type: String, default: null },
    /** The file's name in WAHA's store, for incoming media. Never a link: the file is fetched with the API key. */
    wahaFile: { type: String, default: null },
  },
  { _id: false },
);

const messageSchema = new Schema(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: 'WhatsAppConversation', required: true },
    direction: { type: String, enum: MESSAGE_DIRECTIONS, required: true },
    /** WAHA's message id, once WAHA has one. A message is recorded once per id. */
    wahaId: { type: String },
    body: { type: String, default: '' },
    media: { type: mediaSchema, default: null },
    status: { type: String, enum: MESSAGE_STATUSES, required: true },
    error: { type: String, default: null },
    /** The staff member who sent it from here. Empty for incoming, and for messages sent from the phone. */
    sentBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    timestamp: { type: Date, required: true },
  },
  { timestamps: true },
);
messageSchema.index({ conversationId: 1, timestamp: -1 });
messageSchema.index(
  { wahaId: 1 },
  { unique: true, partialFilterExpression: { wahaId: { $type: 'string' } } },
);

export type WhatsAppMessageRecord = InferSchemaType<typeof messageSchema>;
export const WhatsAppMessageModel = model('WhatsAppMessage', messageSchema, 'whatsappMessages');

/** Every webhook event seen, so a repeat (WAHA retries) is recognised and ignored. */
const eventSchema = new Schema({
  eventId: { type: String, required: true, unique: true },
  type: { type: String, required: true },
  receivedAt: { type: Date, default: () => new Date() },
});
// Long enough to cover WAHA's retries, then gone.
eventSchema.index({ receivedAt: 1 }, { expireAfterSeconds: 14 * 24 * 60 * 60 });

export const WhatsAppEventModel = model('WhatsAppEvent', eventSchema, 'whatsappEvents');
