/** Enquiries from the public contact form (M2) and, later, the chatbot (G2). */
import { z } from 'zod';
import { emailSchema } from './auth.js';
import { paginationQuerySchema, VALIDATION } from './common.js';

export const ENQUIRY_TYPES = ['family', 'property', 'corporate', 'criminal', 'other'] as const;
export const ENQUIRY_STATUSES = ['new', 'in_progress', 'closed'] as const;
export const ENQUIRY_SOURCES = ['form', 'chatbot'] as const;

export type EnquiryType = (typeof ENQUIRY_TYPES)[number];
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];

export const createEnquirySchema = z.object({
  type: z.enum(ENQUIRY_TYPES, { message: VALIDATION.required }),
  name: z
    .string()
    .trim()
    .min(1, { message: VALIDATION.required })
    .max(120, { message: VALIDATION.tooLong }),
  email: emailSchema,
  phone: z.union([
    z.literal('').transform(() => null),
    z.null(),
    z
      .string()
      .trim()
      .regex(/^\+?[0-9 ()-]{7,20}$/, { message: VALIDATION.phone }),
  ]),
  message: z
    .string()
    .trim()
    .min(10, { message: VALIDATION.messageTooShort })
    .max(2000, { message: VALIDATION.tooLong }),
});

export const listEnquiriesQuerySchema = paginationQuerySchema.extend({
  status: z.enum(ENQUIRY_STATUSES).optional(),
  type: z.enum(ENQUIRY_TYPES).optional(),
});

export const updateEnquirySchema = z.object({ status: z.enum(ENQUIRY_STATUSES) });

export const enquirySchema = z.object({
  id: z.string(),
  type: z.enum(ENQUIRY_TYPES),
  name: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
  message: z.string(),
  source: z.enum(ENQUIRY_SOURCES),
  status: z.enum(ENQUIRY_STATUSES),
  createdAt: z.string(),
});

export type CreateEnquiry = z.output<typeof createEnquirySchema>;
export type CreateEnquiryInput = z.input<typeof createEnquirySchema>;
export type ListEnquiriesQuery = z.output<typeof listEnquiriesQuerySchema>;
export type UpdateEnquiry = z.output<typeof updateEnquirySchema>;
export type Enquiry = z.infer<typeof enquirySchema>;
