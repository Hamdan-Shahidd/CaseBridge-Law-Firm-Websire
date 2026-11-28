import {
  CASE_TYPES,
  CLIENT_KINDS,
  createIntakeSchema,
  type CreateIntake,
} from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import {
  applyApiFieldErrors,
  firstError,
  hasFieldErrors,
  useErrorText,
} from '@/components/form/errors';
import { FormField } from '@/components/form/FormField';
import { TextareaField } from '@/components/form/TextareaField';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import type { IntakeValues } from '../values';

interface Props {
  defaultValues: IntakeValues;
  submitLabel: string;
  saving: boolean;
  error: unknown;
  onSave: (values: CreateIntake, onError: (error: unknown) => void) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

/** Client, other side, case type and short facts. */
export function IntakeForm({
  defaultValues,
  submitLabel,
  saving,
  error,
  onSave,
  onDirtyChange,
}: Props) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const kindId = useId();
  const typeId = useId();
  const form = useForm({ resolver: zodResolver(createIntakeSchema), defaultValues });
  const { errors, isDirty } = form.formState;
  const parties = useFieldArray({ control: form.control, name: 'opposingParties' });

  useEffect(() => onDirtyChange?.(isDirty), [isDirty, onDirtyChange]);

  const onSubmit = form.handleSubmit((values) => {
    onSave(values, (failure) =>
      applyApiFieldErrors(failure, form.setError, ['client.name', 'client.email', 'client.phone']),
    );
  });

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="flex flex-col gap-8">
      <ApiErrorAlert error={error && !hasFieldErrors(error) ? error : null} />

      <FieldSet>
        <FieldLegend>{t('intakes.client')}</FieldLegend>
        <FieldGroup>
          <Field className="sm:w-56">
            <FieldLabel htmlFor={kindId}>{t('intakes.kind')}</FieldLabel>
            <NativeSelect id={kindId} className="w-full" {...form.register('client.kind')}>
              {CLIENT_KINDS.map((kind) => (
                <NativeSelectOption key={kind} value={kind}>
                  {t(`intakes.kinds.${kind}`)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <FormField
            label={t('intakes.clientName')}
            dir="auto"
            autoComplete="off"
            error={errors.client?.name}
            {...form.register('client.name')}
          />
          <TextareaField
            label={t('common.optional', { label: t('intakes.clientAliases') })}
            description={t('intakes.aliasesHint')}
            rows={2}
            dir="auto"
            error={firstError(errors.client?.aliases)}
            {...form.register('client.aliases')}
          />
          <FormField
            label={t('common.optional', { label: t('public.contact.email') })}
            description={t('intakes.emailHint')}
            type="email"
            autoComplete="off"
            error={errors.client?.email}
            {...form.register('client.email')}
          />
          <FormField
            label={t('common.optional', { label: t('public.contact.phone') })}
            type="tel"
            autoComplete="off"
            error={errors.client?.phone}
            {...form.register('client.phone')}
          />
        </FieldGroup>
      </FieldSet>

      <FieldSet>
        <FieldLegend>{t('intakes.opposing')}</FieldLegend>
        <FieldDescription>{t('intakes.opposingHint')}</FieldDescription>
        {parties.fields.length === 0 && (
          <p className="type-small text-muted-foreground">{t('availability.none')}</p>
        )}
        <ul className="flex flex-col gap-4">
          {parties.fields.map((field, index) => {
            const label = t('intakes.party', { number: index + 1 });
            return (
              <li key={field.id}>
                <div
                  role="group"
                  aria-label={label}
                  className="flex flex-col gap-4 rounded-xl border bg-card p-4"
                >
                  <FormField
                    label={t('intakes.partyName', { number: index + 1 })}
                    dir="auto"
                    autoComplete="off"
                    error={errors.opposingParties?.[index]?.name}
                    {...form.register(`opposingParties.${index}.name`)}
                  />
                  <TextareaField
                    label={t('common.optional', {
                      label: t('intakes.partyAliases', { number: index + 1 }),
                    })}
                    rows={2}
                    dir="auto"
                    error={firstError(errors.opposingParties?.[index]?.aliases)}
                    {...form.register(`opposingParties.${index}.aliases`)}
                  />
                  <Button
                    type="button"
                    variant="destructive-soft"
                    className="self-start"
                    onClick={() => parties.remove(index)}
                  >
                    {t('intakes.removeParty', { number: index + 1 })}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => parties.append({ name: '', aliases: '' })}
        >
          {t('intakes.addParty')}
        </Button>
      </FieldSet>

      <FieldGroup>
        <Field data-invalid={errors.caseType ? true : undefined} className="sm:w-56">
          <FieldLabel htmlFor={typeId}>{t('intakes.caseType')}</FieldLabel>
          <NativeSelect
            id={typeId}
            className="w-full"
            aria-invalid={errors.caseType ? true : undefined}
            {...form.register('caseType')}
          >
            <NativeSelectOption value="">{t('public.contact.choose')}</NativeSelectOption>
            {CASE_TYPES.map((type) => (
              <NativeSelectOption key={type} value={type}>
                {t(`enquiryTypes.${type}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {errors.caseType && <FieldError>{errorText(errors.caseType.message)}</FieldError>}
        </Field>
        <TextareaField
          label={t('common.optional', { label: t('intakes.facts') })}
          description={t('intakes.factsHint')}
          rows={5}
          dir="auto"
          error={errors.facts}
          {...form.register('facts')}
        />
      </FieldGroup>

      <Button type="submit" size="lg" disabled={saving} className="self-start">
        {saving && <Spinner />}
        {saving ? t('common.saving') : submitLabel}
      </Button>
    </form>
  );
}
