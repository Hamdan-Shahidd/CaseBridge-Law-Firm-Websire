import { CASE_STATUSES, type CaseFilters, type CaseStatus } from '@casebridge/shared';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { useAuth } from '@/features/auth/auth-context';
import type { CaseListFilters } from '../api/cases';

function Choice({
  label,
  value,
  onChange,
  any,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  any: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect
        id={id}
        className="w-full"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <NativeSelectOption value="">{any}</NativeSelectOption>
        {children}
      </NativeSelect>
    </Field>
  );
}

/** Search and filters. Every change goes back to the first page. */
export function CaseFilterBar({
  filters,
  choices,
  onChange,
}: {
  filters: CaseListFilters;
  /** Empty until loaded, or if loading failed: the list still works without them. */
  choices: CaseFilters;
  onChange: (changes: Partial<CaseListFilters>) => void;
}) {
  const { t } = useTranslation();
  const auth = useAuth();
  const role = auth.status === 'authenticated' ? auth.user.role : null;
  const [search, setSearch] = useState(filters.q);
  const searchId = useId();
  const deactivatedId = useId();
  const options = (people: { id: string; name: string }[]) =>
    people.map((person) => (
      <NativeSelectOption key={person.id} value={person.id}>
        {person.name}
      </NativeSelectOption>
    ));

  return (
    <div className="flex flex-col gap-4">
      <form
        role="search"
        className="flex max-w-prose items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          onChange({ q: search.trim() });
        }}
      >
        <Field>
          <FieldLabel htmlFor={searchId}>{t('cases.search')}</FieldLabel>
          <Input
            id={searchId}
            type="search"
            dir="auto"
            maxLength={100}
            placeholder={t('cases.searchHint')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </Field>
        <Button type="submit">{t('cases.searchButton')}</Button>
      </form>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Choice
          label={t('cases.fields.status')}
          any={t('enquiries.anyStatus')}
          value={filters.status}
          onChange={(status) => onChange({ status: status as CaseStatus | '' })}
        >
          {CASE_STATUSES.map((status) => (
            <NativeSelectOption key={status} value={status}>
              {t(`cases.status.${status}`)}
            </NativeSelectOption>
          ))}
        </Choice>
        <Choice
          label={t('intakes.court')}
          any={t('cases.anyCourt')}
          value={filters.court}
          onChange={(court) => onChange({ court })}
        >
          {choices.courts.map((court) => (
            <NativeSelectOption key={court} value={court}>
              {court}
            </NativeSelectOption>
          ))}
        </Choice>
        {/* A Lawyer sees only their own cases, so there is no lawyer to choose. */}
        {role !== 'lawyer' && (
          <Choice
            label={t('cases.lawyer')}
            any={t('cases.anyLawyer')}
            value={filters.lawyerId}
            onChange={(lawyerId) => onChange({ lawyerId })}
          >
            {options(choices.lawyers)}
          </Choice>
        )}
        <Choice
          label={t('intakes.client')}
          any={t('cases.anyClient')}
          value={filters.clientId}
          onChange={(clientId) => onChange({ clientId })}
        >
          {options(choices.clients)}
        </Choice>
      </div>
      {role === 'admin' && (
        <Field orientation="horizontal">
          <Checkbox
            id={deactivatedId}
            checked={filters.deactivated}
            onCheckedChange={(checked) => onChange({ deactivated: checked === true })}
          />
          <FieldLabel htmlFor={deactivatedId}>{t('cases.showDeactivated')}</FieldLabel>
        </Field>
      )}
    </div>
  );
}
