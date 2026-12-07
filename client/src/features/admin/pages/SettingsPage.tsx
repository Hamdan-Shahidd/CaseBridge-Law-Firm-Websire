import { settingsSchema, type Settings, type SettingsInput } from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useId } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PageHeader } from '@/components/content/PageHeader';
import { QueryState } from '@/components/data/QueryState';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { FormField } from '@/components/form/FormField';
import { TextareaField } from '@/components/form/TextareaField';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldLabel } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { useSaveSettings, useSettings } from '@/features/settings/api/settings';
import { usePageMeta } from '@/lib/seo';

const DAYS = [1, 2, 3, 4, 5, 6, 7] as const;

function SettingsForm({ settings }: { settings: Settings }) {
  const { t } = useTranslation();
  const save = useSaveSettings();
  const hoursId = useId();
  const form = useForm({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      ...settings,
      phone: settings.phone ?? '',
      address: settings.address ?? '',
    } as SettingsInput,
  });
  const hours = useFieldArray({ control: form.control, name: 'officeHours' });
  const { errors } = form.formState;
  const onSubmit = form.handleSubmit((values) =>
    save.mutate(values, { onSuccess: () => toast.success(t('settings.saved')) }),
  );

  return (
    <form
      onSubmit={(event) => void onSubmit(event)}
      noValidate
      className="flex max-w-prose flex-col gap-4"
    >
      <FormField
        label={t('settings.name')}
        dir="auto"
        error={errors.name}
        {...form.register('name')}
      />
      <FormField
        label={t('settings.city')}
        dir="auto"
        error={errors.city}
        {...form.register('city')}
      />
      <FormField
        label={t('settings.email')}
        type="email"
        error={errors.email}
        {...form.register('email')}
      />
      <FormField
        label={t('common.optional', { label: t('settings.phone') })}
        type="tel"
        error={errors.phone}
        {...form.register('phone')}
      />
      <TextareaField
        label={t('common.optional', { label: t('settings.address') })}
        rows={3}
        dir="auto"
        error={errors.address}
        {...form.register('address')}
      />
      <fieldset className="flex flex-col gap-3">
        <legend className="type-subheading">{t('settings.hours')}</legend>
        <p className="type-small text-muted-foreground">{t('settings.hoursHint')}</p>
        {DAYS.map((day) => {
          const at = hours.fields.findIndex((entry) => entry.day === day);
          const name = t(`settings.days.${day}`);
          const id = `${hoursId}-${day}`;
          return (
            <div key={day} className="flex flex-wrap items-start gap-3">
              <Field orientation="horizontal" className="w-36 pt-1">
                <Checkbox
                  id={id}
                  checked={at >= 0}
                  onCheckedChange={(checked) => {
                    if (checked === true) hours.append({ day, open: '09:00', close: '17:00' });
                    else hours.remove(at);
                  }}
                />
                <FieldLabel htmlFor={id}>{name}</FieldLabel>
              </Field>
              {at >= 0 && (
                <div className="flex flex-wrap gap-3">
                  <FormField
                    key={`${hours.fields[at]?.id}-open`}
                    label={t('settings.opens', { day: name })}
                    type="time"
                    dir="ltr"
                    error={errors.officeHours?.[at]?.open}
                    {...form.register(`officeHours.${at}.open`)}
                  />
                  <FormField
                    key={`${hours.fields[at]?.id}-close`}
                    label={t('settings.closes', { day: name })}
                    type="time"
                    dir="ltr"
                    error={errors.officeHours?.[at]?.close}
                    {...form.register(`officeHours.${at}.close`)}
                  />
                </div>
              )}
            </div>
          );
        })}
      </fieldset>
      <ApiErrorAlert error={save.error} />
      <Button type="submit" size="lg" disabled={save.isPending} className="self-start">
        {save.isPending && <Spinner />}
        {t('settings.save')}
      </Button>
    </form>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const settings = useSettings();
  usePageMeta({ title: t('settings.title'), description: t('settings.lead'), noIndex: true });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('settings.title')} lead={t('settings.lead')} />
      <QueryState
        query={settings}
        loadingLabel={t('settings.loading')}
        errorMessage={t('settings.loadFailed')}
      >
        {(data) => <SettingsForm settings={data.settings} />}
      </QueryState>
    </div>
  );
}
