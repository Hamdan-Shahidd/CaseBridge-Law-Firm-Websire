import type { FieldError as FormError } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/lib/api';

const KNOWN_CODES = [
  'INVALID_CREDENTIALS',
  'RATE_LIMITED',
  'INVALID_LINK',
  'EMAIL_TAKEN',
  'LAST_ADMIN',
  'CANNOT_DEACTIVATE_SELF',
  'ALREADY_ACTIVE',
  'USER_DEACTIVATED',
  'SLUG_TAKEN',
  'PROFILE_EXISTS',
  'NOT_A_LAWYER',
  'SLOT_TAKEN',
  'SLOT_UNAVAILABLE',
  'HOLD_EXPIRED',
  'TOO_LATE_TO_CHANGE',
  'CHECK_REQUIRED',
  'CHECK_CHANGED',
  'CONFLICT_NOT_CLEARED',
  'NEW_CONFLICT_HITS',
  'CASE_ALREADY_OPENED',
  'CLIENT_EMAIL_REQUIRED',
  'EMAIL_BELONGS_TO_TEAM',
  'EMAIL_BELONGS_TO_OTHER_CLIENT',
  'CLIENT_ACCOUNT_DEACTIVATED',
  'CASE_DEACTIVATED',
  'SYSTEM_EVENT',
  'FILE_TOO_LARGE',
  'FILE_TYPE_NOT_ALLOWED',
  'HEARING_CHANGED',
  'HEARING_NOT_SCHEDULED',
  'CASE_CLOSED',
  'HEARING_DATE_PAST',
  'HEARING_NOT_YET',
  'HEARING_SAME_TIME',
  'CHECKLIST_CHANGED',
  'ITEM_ALREADY_ACCEPTED',
  'CHECKLIST_FILE_MISSING',
  'DUE_DATE_PAST',
  'CHECKLIST_NO_CLIENT',
  'TOO_MANY_FILES',
  'CHAT_SESSION_FULL',
  'CHAT_UNAVAILABLE',
  'DRAFT_NOT_APPROVED',
  'DRAFT_UNAVAILABLE',
  'TIME_ALREADY_BILLED',
  'NO_HOURLY_RATE',
  'INVOICE_STATE',
  'CLIENT_NOT_ON_CASE',
  'INVOICE_EMPTY',
  'PAYMENT_REQUIRED',
  'PAYMENTS_OFF',
  'PAYMENT_UNAVAILABLE',
  'NOT_PAYABLE',
  'NOT_REFUNDABLE',
  'WHATSAPP_OFF',
  'WHATSAPP_UNAVAILABLE',
  'WHATSAPP_ERROR',
  'WHATSAPP_NOT_CONNECTED',
  'WHATSAPP_NO_QR',
  'NOT_ON_WHATSAPP',
  'NETWORK_ERROR',
] as const;

type KnownCode = (typeof KNOWN_CODES)[number];

const isKnown = (code: string): code is KnownCode =>
  (KNOWN_CODES as readonly string[]).includes(code);

/** A translated message for an API error code, or a general one. */
export function useApiErrorMessage() {
  const { t } = useTranslation();
  return (error: unknown) =>
    error instanceof ApiError && isKnown(error.code)
      ? t(`errors.${error.code}`)
      : t('errors.generic');
}

/** Shared schemas use translation keys as messages; anything else is shown as is. */
export function useErrorText() {
  const { t } = useTranslation();
  return (message: string | undefined) =>
    message?.startsWith('validation.') ? t(message as 'validation.required') : message;
}

/** The first message of a list field, whether it is about the list or one of its entries. */
export function firstError(error: unknown): FormError | undefined {
  if (Array.isArray(error)) return (error as (FormError | undefined)[]).find(Boolean);
  return error as FormError | undefined;
}

/** True when the API listed field errors that the form can show beside the fields. */
export function hasFieldErrors(error: unknown): boolean {
  return error instanceof ApiError && error.details.length > 0;
}

/**
 * Puts the API's field errors (`details` paths such as "body.password") on the matching form fields.
 * Returns true if any were placed.
 */
export function applyApiFieldErrors(
  error: unknown,
  setError: (field: never, error: { message: string }) => void,
  fields: readonly string[],
): boolean {
  if (!(error instanceof ApiError)) return false;
  let placed = false;
  for (const detail of error.details) {
    const field = detail.path.replace(/^body\./, '');
    if (fields.includes(field)) {
      setError(field as never, { message: detail.message });
      placed = true;
    }
  }
  return placed;
}
