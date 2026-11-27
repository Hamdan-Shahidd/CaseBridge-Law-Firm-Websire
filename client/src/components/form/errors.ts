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
