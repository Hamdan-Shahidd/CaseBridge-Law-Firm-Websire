import { CASE_STATUSES, CASE_TYPES, updateCaseSchema, type CaseDetail } from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { z } from 'zod';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { firstError } from '@/components/form/errors';
import { FormField } from '@/components/form/FormField';
import { TextareaField } from '@/components/form/TextareaField';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { useUpdateCase } from '../api/cases';

type Values = z.input<typeof updateCaseSchema>;

const valuesOf = (record: CaseDetail): Values => ({
  title: record.title,
  court: record.court ?? '',
  courtCaseNumber: record.courtCaseNumber ?? '',
  judge: record.judge ?? '',
  type: record.type,
  status: record.status,
  // Other spellings are typed one on each line.
  opposingParties: record.opposingParties.map((p) => ({
    name: p.name,
    aliases: p.aliases.join('\n'),
  })),
});

function EditForm({ record, done }: { record: CaseDetail; done: () => void }) {
  const { t } = useTranslation();
  const update = useUpdateCase(record.id);
  const typeId = useId();
  const statusId = useId();
  const form = useForm({
    resolver: zodResolver(updateCaseSchema),
    defaultValues: valuesOf(record),
  });
  const parties = useFieldArray({ control: form.control, name: 'opposingParties' });
  const { errors, dirtyFields } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    // Only what changed is sent, so the audit log names only what changed.
    const changes = Object.fromEntries(
      Object.entries(values).filter(([name]) => name in dirtyFields),
    );
    if (Object.keys(changes).length === 0) return done();
    update.mutate(changes, {
      onSuccess: () => {
        toast.success(t('cases.saved'));
        done();
      },
    });
  });

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="flex flex-col gap-4">
      <FormField
        label={t('intakes.caseTitle')}
        dir="auto"
        error={errors.title}
        {...form.register('title')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={statusId}>{t('cases.fields.status')}</FieldLabel>
          <NativeSelect id={statusId} className="w-full" {...form.register('status')}>
            {CASE_STATUSES.map((status) => (
              <NativeSelectOption key={status} value={status}>
                {t(`cases.status.${status}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field>
          <FieldLabel htmlFor={typeId}>{t('intakes.caseType')}</FieldLabel>
          <NativeSelect id={typeId} className="w-full" {...form.register('type')}>
            {CASE_TYPES.map((type) => (
              <NativeSelectOption key={type} value={type}>
                {t(`enquiryTypes.${type}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <p className="type-small text-muted-foreground">{t('cases.statusHint')}</p>
      <FormField
        label={t('common.optional', { label: t('intakes.court') })}
        dir="auto"
        error={errors.court}
        {...form.register('court')}
      />
      <FormField
        label={t('common.optional', { label: t('cases.fields.courtCaseNumber') })}
        dir="auto"
        error={errors.courtCaseNumber}
        {...form.register('courtCaseNumber')}
      />
      <FormField
        label={t('common.optional', { label: t('cases.fields.judge') })}
        dir="auto"
        error={errors.judge}
        {...form.register('judge')}
      />
      <FieldSet>
        <FieldLegend variant="label">{t('intakes.opposing')}</FieldLegend>
        {parties.fields.map((field, index) => (
          <div key={field.id} className="flex flex-col gap-3 rounded-lg border p-3">
            <FormField
              label={t('intakes.partyName', { number: index + 1 })}
              dir="auto"
              error={errors.opposingParties?.[index]?.name}
              {...form.register(`opposingParties.${index}.name`)}
            />
            <TextareaField
              label={t('common.optional', {
                label: t('intakes.partyAliases', { number: index + 1 }),
              })}
              description={t('intakes.aliasesHint')}
              rows={2}
              dir="auto"
              error={firstError(errors.opposingParties?.[index]?.aliases)}
              {...form.register(`opposingParties.${index}.aliases`)}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="self-start"
              onClick={() => parties.remove(index)}
            >
              {t('intakes.removeParty', { number: index + 1 })}
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => parties.append({ name: '', aliases: '' })}
        >
          {t('intakes.addParty')}
        </Button>
      </FieldSet>
      <ApiErrorAlert error={update.error} />
      <Button type="submit" size="lg" disabled={update.isPending} className="self-start">
        {update.isPending && <Spinner />}
        {t('intakes.saveChanges')}
      </Button>
    </form>
  );
}

export function EditCaseDialog({ record }: { record: CaseDetail }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">{t('cases.edit')}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('cases.edit')}</DialogTitle>
          <DialogDescription>
            <bdi>{record.caseNumber}</bdi>
          </DialogDescription>
        </DialogHeader>
        <EditForm record={record} done={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
