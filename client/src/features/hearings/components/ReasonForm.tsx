import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { TextareaField } from '@/components/form/TextareaField';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

/** One required box of text and a button, such as a reason for cancelling a hearing. */
export function ReasonForm({
  label,
  hint,
  submit,
  destructive,
  maxLength,
  pending,
  error,
  onSubmit,
}: {
  label: string;
  hint?: string;
  submit: string;
  destructive?: boolean;
  maxLength?: number;
  pending: boolean;
  error: unknown;
  onSubmit: (text: string) => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [missing, setMissing] = useState(false);

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim()) return setMissing(true);
        onSubmit(text.trim());
      }}
    >
      <TextareaField
        label={label}
        {...(hint && { description: hint })}
        rows={3}
        dir="auto"
        maxLength={maxLength ?? (destructive ? 500 : 1000)}
        value={text}
        error={
          missing && !text.trim()
            ? { type: 'required', message: t('validation.required') }
            : undefined
        }
        onChange={(event) => setText(event.target.value)}
      />
      <ApiErrorAlert error={error} />
      <Button
        type="submit"
        size="lg"
        variant={destructive ? 'destructive' : 'default'}
        disabled={pending}
        className="self-start"
      >
        {pending && <Spinner />}
        {submit}
      </Button>
    </form>
  );
}
