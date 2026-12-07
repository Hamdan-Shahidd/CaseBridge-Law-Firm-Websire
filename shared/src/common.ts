import { z } from 'zod';

/**
 * Validation messages are translation keys (see client/src/i18n/locales/en.json, `validation.*`),
 * so forms can show them in the user's language and API clients get a stable code.
 */
export const VALIDATION = {
  required: 'validation.required',
  email: 'validation.email',
  tooLong: 'validation.tooLong',
  phone: 'validation.phone',
  passwordTooShort: 'validation.passwordTooShort',
  passwordTooLong: 'validation.passwordTooLong',
  passwordMatchesEmail: 'validation.passwordMatchesEmail',
  invalidLink: 'validation.invalidLink',
  nothingToUpdate: 'validation.nothingToUpdate',
  slug: 'validation.slug',
  slugRequired: 'validation.slugRequired',
  tooMany: 'validation.tooMany',
  messageTooShort: 'validation.messageTooShort',
  timeStep: 'validation.timeStep',
  time: 'validation.time',
  timeOrder: 'validation.timeOrder',
  rangeOverlap: 'validation.rangeOverlap',
  breakOutsideHours: 'validation.breakOutsideHours',
  date: 'validation.date',
  httpsUrl: 'validation.httpsUrl',
  oneLine: 'validation.oneLine',
  templateSyntax: 'validation.templateSyntax',
  templateWord: 'validation.templateWord',
  templateRequired: 'validation.templateRequired',
  amount: 'validation.amount',
  minutes: 'validation.minutes',
} as const;

/** A phone number as people write it: digits, spaces and an optional leading +. */
export const phoneNumberSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]{7,20}$/, { message: VALIDATION.phone });

/** A MongoDB ObjectId as a 24-character hex string. */
export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i);

export const idParamsSchema = z.object({ id: objectIdSchema });

/** `?page=1&limit=20`. A limit above 100 is lowered to 100. */
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .default(20)
    .transform((limit) => Math.min(limit, 100)),
});

export function paginatedSchema<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    page: z.number().int(),
    limit: z.number().int(),
    total: z.number().int(),
  });
}

export type Paginated<T> = { items: T[]; page: number; limit: number; total: number };

export const LANGUAGES = ['en', 'ur'] as const;

export type Language = (typeof LANGUAGES)[number];
