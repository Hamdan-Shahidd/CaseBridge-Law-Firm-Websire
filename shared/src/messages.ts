/** Secure messages between a case's clients and the firm (M7). One thread for each case. */
import { z } from 'zod';
import { objectIdSchema, VALIDATION } from './common.js';

export const MAX_MESSAGE_LENGTH = 4000;
export const MAX_ATTACHMENTS = 3;

export const MESSAGE_ERRORS = { tooManyFiles: 'TOO_MANY_FILES' } as const;

/** The text of a message, sent in a form beside any files. Either may be empty, not both. */
export const sendMessageSchema = z.object({
  body: z.string().trim().max(MAX_MESSAGE_LENGTH, { message: VALIDATION.tooLong }).default(''),
});

export const attachmentParamsSchema = z.object({
  id: objectIdSchema,
  attachmentId: objectIdSchema,
});

export const messageSchema = z.object({
  id: z.string(),
  body: z.string(),
  senderName: z.string(),
  /** Whether a client or someone at the firm wrote it. */
  from: z.enum(['client', 'firm']),
  mine: z.boolean(),
  /** From someone else and not yet marked as read by the person asking. */
  unread: z.boolean(),
  attachments: z.array(
    z.object({
      id: z.string(),
      fileName: z.string(),
      mimeType: z.string(),
      size: z.number().int(),
    }),
  ),
  createdAt: z.string(),
});

export const messageResponseSchema = z.object({ message: messageSchema });

export type Message = z.infer<typeof messageSchema>;
