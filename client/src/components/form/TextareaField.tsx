import { useId, type ComponentProps } from 'react';
import type { FieldError as FormError } from 'react-hook-form';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { useErrorText } from './errors';

type Props = ComponentProps<typeof Textarea> & {
  label: string;
  description?: string;
  error?: FormError | undefined;
};

/** A labelled multi-line field, linked to its error and hint like FormField. */
export function TextareaField({ label, description, error, ...textareaProps }: Props) {
  const id = useId();
  const errorText = useErrorText();
  const descriptionId = description ? `${id}-description` : undefined;
  const errorId = error ? `${id}-error` : undefined;

  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={[descriptionId, errorId].filter(Boolean).join(' ') || undefined}
        {...textareaProps}
      />
      {description && <FieldDescription id={descriptionId}>{description}</FieldDescription>}
      {error && <FieldError id={errorId}>{errorText(error.message)}</FieldError>}
    </Field>
  );
}
