/** The in-app bell, the email delivery log and the editable email templates (M9). */
import { z } from 'zod';
import { paginationQuerySchema, VALIDATION } from './common.js';

export const DELIVERY_STATUSES = ['pending', 'sending', 'sent', 'failed'] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

/** One entry in a person's bell. Never the email's text, which may hold a sign-in link. */
export const bellItemSchema = z.object({
  id: z.string(),
  type: z.string(),
  subject: z.string(),
  /** A page of the app, such as "/portal/cases/…". */
  link: z.string().nullable(),
  read: z.boolean(),
  createdAt: z.string(),
});

export const unreadCountSchema = z.object({ unread: z.number().int() });

export const deliveryQuerySchema = paginationQuerySchema.extend({
  status: z.enum(DELIVERY_STATUSES).optional(),
  type: z.string().max(60).optional(),
});

/** A line of the delivery log. Again, never the text. */
export const deliverySchema = z.object({
  id: z.string(),
  type: z.string(),
  to: z.string(),
  subject: z.string(),
  status: z.enum(DELIVERY_STATUSES),
  attempts: z.number().int(),
  lastError: z.string().nullable(),
  createdAt: z.string(),
  sentAt: z.string().nullable(),
  nextAttemptAt: z.string().nullable(),
});

const line = (max: number) =>
  z
    .string()
    .trim()
    .min(1, { message: VALIDATION.required })
    .max(max, { message: VALIDATION.tooLong });

/** Empty Urdu fields mean "use the English". */
const optional = (schema: z.ZodString) =>
  z.union([z.literal('').transform(() => null), z.null(), schema]).default(null);

const oneLine = line(200).regex(/^[^\r\n]*$/, { message: VALIDATION.oneLine });

export const updateTemplateSchema = z.object({
  subject: z.object({ en: oneLine, ur: optional(oneLine) }),
  body: z.object({ en: line(5000), ur: optional(line(5000)) }),
});

export const templateKeyParamsSchema = z.object({ key: z.string().min(1).max(60) });

export const emailTemplateSchema = z.object({
  key: z.string(),
  subject: z.object({ en: z.string(), ur: z.string().nullable() }),
  body: z.object({ en: z.string(), ur: z.string().nullable() }),
  /** The words that may be written between {{ and }}, and which of them must appear. */
  variables: z.array(z.object({ name: z.string(), required: z.boolean() })),
  /** Differs from the text the app came with. */
  changed: z.boolean(),
});

export const emailTemplatesSchema = z.object({ templates: z.array(emailTemplateSchema) });
export const emailTemplateResponseSchema = z.object({ template: emailTemplateSchema });

export const TEMPLATE_ERRORS = { invalid: 'TEMPLATE_INVALID' } as const;

export type BellItem = z.infer<typeof bellItemSchema>;
export type Delivery = z.infer<typeof deliverySchema>;
export type DeliveryQuery = z.output<typeof deliveryQuerySchema>;
export type UpdateTemplate = z.output<typeof updateTemplateSchema>;
export type UpdateTemplateInput = z.input<typeof updateTemplateSchema>;
export type EmailTemplateView = z.infer<typeof emailTemplateSchema>;
