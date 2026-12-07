import { z } from 'zod';
import { LANGUAGES, VALIDATION } from './common.js';
import { ROLES } from './roles.js';

export const PASSWORD_MIN_LENGTH = 10;

/** bcrypt ignores everything after 72 bytes. Urdu characters take 2–3 bytes each in UTF-8. */
export const PASSWORD_MAX_BYTES = 72;

/** UTF-8 length without TextEncoder, which this package's (DOM-free) types don't include. */
function utf8Bytes(value: string): number {
  let bytes = 0;
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, { message: VALIDATION.required })
  .max(254, { message: VALIDATION.tooLong })
  .pipe(z.email({ message: VALIDATION.email }));

/** The rules for choosing a password. Not used for login, so old passwords still work. */
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, { message: VALIDATION.passwordTooShort })
  .refine((value) => utf8Bytes(value) <= PASSWORD_MAX_BYTES, {
    message: VALIDATION.passwordTooLong,
  });

/** One-time links carry 32 random bytes, base64url-encoded. */
export const linkTokenSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/, { message: VALIDATION.invalidLink });

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, { message: VALIDATION.required }).max(1024),
});

export const forgotPasswordRequestSchema = z.object({ email: emailSchema });

export const setPasswordRequestSchema = z.object({
  token: linkTokenSchema,
  password: passwordSchema,
});

/** A signed-in person choosing the language of their pages and emails. */
export const updateLanguageSchema = z.object({ language: z.enum(LANGUAGES) });

export type UpdateLanguage = z.infer<typeof updateLanguageSchema>;

export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;
export type SetPasswordRequest = z.infer<typeof setPasswordRequestSchema>;

export const USER_STATUSES = ['invited', 'active', 'deactivated'] as const;

export type UserStatus = (typeof USER_STATUSES)[number];

/** The only shape in which a user leaves the API. */
export const userSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: z.enum(ROLES),
  phone: z.string().nullable(),
  language: z.enum(LANGUAGES),
  status: z.enum(USER_STATUSES),
  lastLoginAt: z.string().nullable(),
  createdAt: z.string(),
});

export type User = z.infer<typeof userSchema>;

/** Error codes the auth endpoints return, for the client to act on. */
export const AUTH_ERRORS = {
  invalidCredentials: 'INVALID_CREDENTIALS',
  unauthenticated: 'UNAUTHENTICATED',
  tokenExpired: 'TOKEN_EXPIRED',
  refreshRace: 'REFRESH_RACE',
  invalidLink: 'INVALID_LINK',
} as const;
