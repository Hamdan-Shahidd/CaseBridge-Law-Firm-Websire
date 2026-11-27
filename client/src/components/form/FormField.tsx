import { useId, type ComponentProps } from 'react';
import type { FieldError as FormError } from 'react-hook-form';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useErrorText } from './errors';

type FormFieldProps = ComponentProps<typeof Input> & {
  label: string;
  description?: string;
  error?: FormError | undefined;
};

/** Emails, phone numbers and passwords read left to right even on an Urdu page. */
const LEFT_TO_RIGHT_TYPES = new Set(['email', 'tel', 'password', 'url']);

/** A labelled input whose error is announced and linked to it for screen readers. */
export function FormField({ label, description, error, ...inputProps }: FormFieldProps) {
  const id = useId();
  const errorText = useErrorText();
  const descriptionId = description ? `${id}-description` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const dir =
    inputProps.dir ?? (LEFT_TO_RIGHT_TYPES.has(inputProps.type ?? '') ? 'ltr' : undefined);

  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        dir={dir}
        aria-invalid={error ? true : undefined}
        aria-describedby={[descriptionId, errorId].filter(Boolean).join(' ') || undefined}
        {...inputProps}
      />
      {description && <FieldDescription id={descriptionId}>{description}</FieldDescription>}
      {error && <FieldError id={errorId}>{errorText(error.message)}</FieldError>}
    </Field>
  );
}
