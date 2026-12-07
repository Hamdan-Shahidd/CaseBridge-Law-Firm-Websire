/**
 * The website chat (G2): what the widget sends and receives, what staff review, and the JSON the
 * AI service sends back. The AI service never touches the database; Express validates its answers
 * against these schemas before saving or showing anything.
 */
import { z } from 'zod';
import { emailSchema } from './auth.js';
import { objectIdSchema, paginationQuerySchema, phoneNumberSchema, VALIDATION } from './common.js';
import { CONSULTATION_MODES } from './booking.js';
import { personNameSchema } from './users.js';

export const CHAT_MESSAGE_MAX = 1000;
/** A conversation stops here, so one visitor cannot run up the model bill. */
export const CHAT_SESSION_MESSAGE_LIMIT = 40;
/** Saved conversations are deleted after this long. */
export const CHAT_RETENTION_DAYS = 180;
/** How many earlier messages the model sees. */
export const CHAT_HISTORY_MESSAGES = 30;

export const CHAT_ERRORS = {
  /** This conversation has reached its message limit. */
  sessionFull: 'CHAT_SESSION_FULL',
  /** The AI service cannot be reached or is switched off. */
  unavailable: 'CHAT_UNAVAILABLE',
  /** A tool asked to hold a time that was never offered in this conversation. */
  slotNotOffered: 'SLOT_NOT_OFFERED',
  noHold: 'NO_HOLD',
} as const;

export const GUARDRAILS = [
  'legal_advice',
  'unoffered_time',
  'unavailable',
  'rounds',
  'busy',
] as const;
export type Guardrail = (typeof GUARDRAILS)[number];

/** One open time. `slotId` is issued by Express and only means something in its conversation. */
export const chatSlotSchema = z.object({
  slotId: z.string().regex(/^[A-Za-z0-9]{4,40}$/),
  /** In Pakistan time, such as "Tue 3 Dec, 10:00 am". */
  label: z.string().max(120),
  lawyerName: z.string().max(120),
  modes: z.array(z.enum(CONSULTATION_MODES)).min(1),
});

export const chatBookingSchema = z.object({
  id: z.string(),
  label: z.string(),
  lawyerName: z.string(),
});

// ---- Visitors ---------------------------------------------------------------------------------

export const startChatResponseSchema = z.object({
  sessionId: objectIdSchema,
  /** False when no AI service is set up: the widget offers a booking and "Ask a person" only. */
  enabled: z.boolean(),
});

export const sendChatMessageSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, { message: VALIDATION.required })
    .max(CHAT_MESSAGE_MAX, { message: VALIDATION.tooLong }),
});

export const chatSessionParamsSchema = z.object({ id: objectIdSchema });

export const chatReplySchema = z.object({
  text: z.string(),
  slots: z.array(chatSlotSchema),
  booking: chatBookingSchema.nullable(),
  guardrail: z.enum(GUARDRAILS).nullable(),
});

export const sendChatMessageResponseSchema = z.object({
  reply: chatReplySchema,
  /** Messages left in this conversation. */
  remaining: z.number().int().min(0),
});

export const askPersonSchema = z.object({
  name: personNameSchema,
  email: emailSchema,
  phone: z.union([z.literal('').transform(() => null), z.null(), phoneNumberSchema]),
  // The form sends this schema's own output, so null must be accepted back.
  message: z
    .union([z.null(), z.string().trim().max(2000, { message: VALIDATION.tooLong })])
    .optional()
    .transform((value) => value || null),
});

// ---- Staff ------------------------------------------------------------------------------------

export const listChatsQuerySchema = paginationQuerySchema.extend({
  /** Only conversations where a guardrail stepped in. */
  flagged: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});

export const chatMessageViewSchema = z.object({
  role: z.enum(['user', 'assistant']),
  text: z.string(),
  at: z.string(),
  slots: z.array(chatSlotSchema),
  guardrail: z.enum(GUARDRAILS).nullable(),
});

export const chatSummarySchema = z.object({
  id: z.string(),
  startedAt: z.string(),
  lastMessageAt: z.string(),
  messageCount: z.number().int(),
  flagged: z.boolean(),
  booked: z.boolean(),
  askedPerson: z.boolean(),
  /** The visitor's first message, as a preview. */
  preview: z.string(),
});

export const chatTranscriptSchema = chatSummarySchema.extend({
  messages: z.array(chatMessageViewSchema),
  /** Tool calls and what stopped them; never the visitor's words. */
  events: z.array(z.object({ tool: z.string(), ok: z.boolean(), ms: z.number(), at: z.string() })),
  enquiryId: z.string().nullable(),
  bookingId: z.string().nullable(),
  tokens: z.object({ input: z.number().int(), output: z.number().int() }),
});

// ---- The AI service's answers --------------------------------------------------------------------

export const aiChatResponseSchema = z.object({
  reply: z.string().min(1).max(4000),
  slots: z.array(chatSlotSchema).max(12),
  booking: chatBookingSchema.nullable().optional(),
  guardrail: z.enum(GUARDRAILS).nullable().optional(),
  events: z.array(z.object({ tool: z.string(), ok: z.boolean(), ms: z.number() })).max(50),
  usage: z.object({
    provider: z.string(),
    model: z.string().nullable().optional(),
    inputTokens: z.number().int().min(0),
    outputTokens: z.number().int().min(0),
  }),
});

export type ChatSlot = z.infer<typeof chatSlotSchema>;
export type ChatBooking = z.infer<typeof chatBookingSchema>;
export type ChatReply = z.infer<typeof chatReplySchema>;
export type StartChatResponse = z.infer<typeof startChatResponseSchema>;
export type SendChat = z.output<typeof sendChatMessageSchema>;
export type SendChatMessageResponse = z.infer<typeof sendChatMessageResponseSchema>;
export type AskPerson = z.output<typeof askPersonSchema>;
export type AskPersonInput = z.input<typeof askPersonSchema>;
export type ListChatsQuery = z.output<typeof listChatsQuerySchema>;
export type ChatMessageView = z.infer<typeof chatMessageViewSchema>;
export type ChatSummary = z.infer<typeof chatSummarySchema>;
export type ChatTranscript = z.infer<typeof chatTranscriptSchema>;
export type AiChatResponse = z.infer<typeof aiChatResponseSchema>;
