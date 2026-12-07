import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { useAuditFilters, type AuditFilterValues } from '../api/admin';
import { useAuditWords } from '../words';

type Choice = { value: string; text: string };

/** What to show of the activity log. Nothing changes until "Show entries" is pressed. */
export function AuditFilters({
  values,
  apply,
}: {
  values: AuditFilterValues;
  apply: (values: Partial<AuditFilterValues>) => void;
}) {
  const { t } = useTranslation();
  const words = useAuditWords();
  const choices = useAuditFilters().data;
  const [draft, setDraft] = useState(values);
  const id = useId();
  const change = (name: string, value: string) => setDraft({ ...draft, [name]: value });

  const select = (
    name: 'userId' | 'entity' | 'action',
    label: string,
    any: string,
    options: Choice[],
  ) => (
    <Field>
      <FieldLabel htmlFor={`${id}-${name}`}>{label}</FieldLabel>
      <NativeSelect
        id={`${id}-${name}`}
        className="w-full"
        value={draft[name]}
        onChange={(e) => change(name, e.target.value)}
      >
        <NativeSelectOption value="">{any}</NativeSelectOption>
        {options.map((option) => (
          <NativeSelectOption key={option.value} value={option.value}>
            {option.text}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  );
  const input = (name: 'from' | 'to' | 'caseNumber', label: string, type: 'date' | 'text') => (
    <Field>
      <FieldLabel htmlFor={`${id}-${name}`}>{label}</FieldLabel>
      <Input
        id={`${id}-${name}`}
        type={type}
        dir="ltr"
        value={draft[name]}
        onChange={(e) => change(name, e.target.value)}
      />
    </Field>
  );
  const people = (choices?.users ?? []).map((u) => ({ value: u.id, text: u.name }));
  const entities = (choices?.entities ?? []).map((e) => ({ value: e, text: words.entity(e) }));
  const actions = (choices?.actions ?? []).map((a) => ({ value: a, text: words.action(a) }));

  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        apply(draft);
      }}
      className="flex flex-col gap-3"
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {select('userId', t('audit.person'), t('audit.anyone'), people)}
        {select('entity', t('audit.record'), t('audit.anything'), entities)}
        {select('action', t('audit.action'), t('audit.anything'), actions)}
        {input('from', t('audit.from'), 'date')}
        {input('to', t('audit.to'), 'date')}
        {input('caseNumber', t('audit.caseNumber'), 'text')}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit">{t('audit.apply')}</Button>
        <Button type="button" variant="outline" onClick={() => apply({})}>
          {t('audit.clear')}
        </Button>
      </div>
    </form>
  );
}
