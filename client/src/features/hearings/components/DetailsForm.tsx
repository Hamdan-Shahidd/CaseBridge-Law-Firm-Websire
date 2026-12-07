import { createHearingSchema } from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { z } from 'zod';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { FormField } from '@/components/form/FormField';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { todayInPakistan } from '@/lib/dates';

type Values = z.input<typeof createHearingSchema>;
type Parsed = z.output<typeof createHearingSchema>;

/** A hearing's court and purpose, and for a new one its date and time. */
export function DetailsForm({
  initial,
  withDate,
  submit,
  pending,
  error,
  onSubmit,
}: {
  initial: Values;
  withDate: boolean;
  submit: string;
  pending: boolean;
  error: unknown;
  onSubmit: (values: Parsed) => void;
}) {
  const { t } = useTranslation();
  const form = useForm({ resolver: zodResolver(createHearingSchema), defaultValues: initial });
  const { errors } = form.formState;
  const send = form.handleSubmit(onSubmit);

  return (
    <form onSubmit={(event) => void send(event)} noValidate className="flex flex-col gap-4">
      {withDate && (
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label={t('hearings.date')}
            type="date"
            dir="ltr"
            min={todayInPakistan()}
            error={errors.date}
            {...form.register('date')}
          />
          <FormField
            label={t('common.optional', { label: t('hearings.time') })}
            type="time"
            dir="ltr"
            error={errors.time}
            {...form.register('time')}
          />
        </div>
      )}
      <FormField
        label={t('hearings.purpose')}
        description={t('hearings.purposeHint')}
        dir="auto"
        error={errors.purpose}
        {...form.register('purpose')}
      />
      <FormField
        label={t('common.optional', { label: t('intakes.court') })}
        dir="auto"
        error={errors.court}
        {...form.register('court')}
      />
      <ApiErrorAlert error={error} />
      <Button type="submit" size="lg" disabled={pending} className="self-start">
        {pending && <Spinner />}
        {submit}
      </Button>
    </form>
  );
}
