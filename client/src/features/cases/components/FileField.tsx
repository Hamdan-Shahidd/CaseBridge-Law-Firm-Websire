import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ACCEPT, type FileProblem } from '../files';

/** Choosing one file, with the accepted types and size said up front. */
export function FileField({
  problem,
  onChange,
}: {
  problem: FileProblem | null;
  onChange: (file: File | null) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;

  return (
    <Field data-invalid={problem ? true : undefined}>
      <FieldLabel htmlFor={id}>{t('cases.documents.file')}</FieldLabel>
      <Input
        id={id}
        type="file"
        accept={ACCEPT}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `${hintId} ${errorId}` : hintId}
        onChange={(event) => onChange(event.target.files?.[0] ?? null)}
      />
      <FieldDescription id={hintId}>{t('cases.documents.fileHint')}</FieldDescription>
      {problem && <FieldError id={errorId}>{t(`cases.documents.problem.${problem}`)}</FieldError>}
    </Field>
  );
}
