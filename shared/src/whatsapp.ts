/** WhatsApp messaging through WAHA: what the API shows the staff. Credentials never appear here. */
import { z } from 'zod';
import { objectIdSchema } from './common.js';

/** The session states WAHA reports, plus the ones that mean "not reachable" or "not made yet". */
export const WHATSAPP_STATUSES = [
  'NOT_CONFIGURED',
  'UNREACHABLE',
  'NOT_CREATED',
  'STOPPED',
  'STARTING',
  'SCAN_QR_CODE',
  'PASSKEY_REQUIRED',
  'PASSKEY_CONFIRMATION_REQUIRED',
  'WORKING',
  'FAILED',
] as const;
export type WhatsAppStatus = (typeof WHATSAPP_STATUSES)[number];

/** How a person should read a status: connected, connecting, or disconnected. */
export type WhatsAppConnection = 'connected' | 'connecting' | 'disconnected';

export const whatsappConnectionOf = (status: WhatsAppStatus): WhatsAppConnection => {
  if (status === 'WORKING') return 'connected';
  if (
    status === 'STARTING' ||
    status === 'SCAN_QR_CODE' ||
    status === 'PASSKEY_REQUIRED' ||
    status === 'PASSKEY_CONFIRMATION_REQUIRED'
  ) {
    return 'connecting';
  }
  return 'disconnected';
};

export const MESSAGE_DIRECTIONS = ['in', 'out'] as const;
export const MESSAGE_STATUSES = ['pending', 'sent', 'delivered', 'read', 'failed'] as const;
export type WhatsAppMessageStatus = (typeof MESSAGE_STATUSES)[number];

export const MAX_WHATSAPP_TEXT = 4096;

export const whatsappStatusSchema = z.object({
  configured: z.boolean(),
  status: z.enum(WHATSAPP_STATUSES),
  /** The connected number, digits only. */
  phone: z.string().nullable(),
  name: z.string().nullable(),
  /** Why it is not working, in plain words, when WAHA or WhatsApp reported a problem. */
  error: z.string().nullable(),
  updatedAt: z.string().nullable(),
});

export const whatsappQrSchema = z.object({ mimetype: z.string(), data: z.string() });

export const whatsappConversationSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  /** Digits, or null when WhatsApp shows the contact only by a private id. */
  phone: z.string().nullable(),
  lastMessageAt: z.string(),
  lastMessage: z.string(),
  lastDirection: z.enum(MESSAGE_DIRECTIONS),
  unread: z.number().int().nonnegative(),
});

export const whatsappMessageSchema = z.object({
  id: z.string(),
  direction: z.enum(MESSAGE_DIRECTIONS),
  body: z.string(),
  status: z.enum(MESSAGE_STATUSES),
  error: z.string().nullable(),
  media: z
    .object({ mimetype: z.string(), filename: z.string().nullable(), downloadable: z.boolean() })
    .nullable(),
  sentByName: z.string().nullable(),
  timestamp: z.string(),
});

export const whatsappMessageResultSchema = z.object({
  conversation: whatsappConversationSchema,
  message: whatsappMessageSchema,
});

export const listWhatsappConversationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  q: z.string().trim().max(60).optional(),
});

/** The text fields of a send. A file may come with them as a multipart upload. */
export const sendWhatsappMessageSchema = z
  .object({
    conversationId: objectIdSchema.optional(),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ()-]{7,20}$/)
      .optional(),
    text: z.string().trim().max(MAX_WHATSAPP_TEXT).default(''),
  })
  .refine((value) => Boolean(value.conversationId) !== Boolean(value.phone), {
    message: 'Give either a conversation or a phone number.',
  });

export type WhatsappStatusView = z.infer<typeof whatsappStatusSchema>;
export type WhatsappConversation = z.infer<typeof whatsappConversationSchema>;
export type WhatsappMessage = z.infer<typeof whatsappMessageSchema>;
export type WhatsappMessageResult = z.infer<typeof whatsappMessageResultSchema>;
export type SendWhatsappMessage = z.output<typeof sendWhatsappMessageSchema>;
export type ListWhatsappConversationsQuery = z.output<typeof listWhatsappConversationsQuerySchema>;
