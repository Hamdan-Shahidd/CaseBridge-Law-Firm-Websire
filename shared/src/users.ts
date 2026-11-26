import { z } from 'zod';
import { emailSchema, USER_STATUSES } from './auth.js';
import { LANGUAGES, paginationQuerySchema, VALIDATION } from './common.js';
import { ROLES } from './roles.js';

const nameSchema = z
  .string()
  .trim()
  .min(1, { message: VALIDATION.required })
  .max(120, { message: VALIDATION.tooLong });

/** An empty box means "no phone". */
const phoneSchema = z.union([
  z.literal('').transform(() => null),
  z.null(),
  z
    .string()
    .trim()
    .regex(/^\+?[0-9 ()-]{7,20}$/, { message: VALIDATION.phone }),
]);

export const createUserRequestSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  role: z.enum(ROLES),
  phone: phoneSchema.optional(),
  language: z.enum(LANGUAGES).default('en'),
});

export const updateUserRequestSchema = z
  .object({
    name: nameSchema,
    role: z.enum(ROLES),
    phone: phoneSchema,
    language: z.enum(LANGUAGES),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: VALIDATION.nothingToUpdate });

export const listUsersQuerySchema = paginationQuerySchema.extend({
  role: z.enum(ROLES).optional(),
  status: z.enum(USER_STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
});

export type CreateUserRequest = z.input<typeof createUserRequestSchema>;
export type UpdateUserRequest = z.infer<typeof updateUserRequestSchema>;
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
