/** The Admin's FAQ list. The chatbot answers fees, hours and policies from it and nothing else. */
import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema, VALIDATION } from './common.js';

export const FAQ_QUESTION_MAX = 300;
export const FAQ_ANSWER_MAX = 1000;

const question = z
  .string()
  .trim()
  .min(1, { message: VALIDATION.required })
  .max(FAQ_QUESTION_MAX, { message: VALIDATION.tooLong });
const answer = z
  .string()
  .trim()
  .min(1, { message: VALIDATION.required })
  .max(FAQ_ANSWER_MAX, { message: VALIDATION.tooLong });
const order = z.coerce.number().int().min(0).max(10_000);

export const faqInputSchema = z.object({
  question,
  answer,
  order: order.default(0),
  isActive: z.boolean().default(true),
});

/** Written out rather than `.partial()`, which would keep the defaults and reset those fields. */
export const updateFaqSchema = z
  .object({
    question: question.optional(),
    answer: answer.optional(),
    order: order.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: VALIDATION.nothingToUpdate });

export const faqParamsSchema = z.object({ id: objectIdSchema });

export const listFaqsQuerySchema = paginationQuerySchema;

export const faqSchema = z.object({
  id: z.string(),
  question: z.string(),
  answer: z.string(),
  order: z.number().int(),
  isActive: z.boolean(),
  updatedAt: z.string(),
});

export type FaqInput = z.input<typeof faqInputSchema>;
export type CreateFaq = z.output<typeof faqInputSchema>;
export type UpdateFaq = z.output<typeof updateFaqSchema>;
export type Faq = z.infer<typeof faqSchema>;
export type ListFaqsQuery = z.output<typeof listFaqsQuerySchema>;
