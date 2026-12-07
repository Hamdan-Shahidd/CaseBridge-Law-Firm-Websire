import { rescheduleHearingSchema, type Hearing } from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { z } from 'zod';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { FormField } from '@/components/form/FormField';
import { TextareaField } from '@/components/form/TextareaField';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { todayInPakistan } from '@/lib/dates';
import { useReschedule } from '../api/hearings';

type Values = z.input<typeof rescheduleHearingSchema>;

/** A new date or time, with the reason, which is kept in the history and not sent to anyone. */
export function RescheduleForm({ hearing, done }: { hearing: Hearing; done: () => void }) {
  const { t } = useTranslation();
  const move = useReschedule(hearing);
  const form = useForm({
    resolver: zodResolver(rescheduleHearingSchema),
    defaultValues: {
      date: hearing.date,
      time: hearing.time ?? '',
      reason: '',
      sequence: hearing.sequence,
    } as Values,
  });
  const { errors } = form.formState;
  const onSubmit = form.handleSubmit((values) =>
    // The sequence is the one the form was opened with, so a change made meanwhile is refused.
    move.mutate(values, {
      onSuccess: () => {
        toast.success(t('hearings.moved'));
        done();
      },
    }),
  );

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label={t('hearings.newDate')}
          type="date"
          dir="ltr"
          min={todayInPakistan()}
          error={errors.date}
          {...form.register('date')}
        />
        <FormField
          label={t('common.optional', { label: t('hearings.newTime') })}
          type="time"
          dir="ltr"
          error={errors.time}
          {...form.register('time')}
        />
      </div>
      <TextareaField
        label={t('hearings.reason')}
        description={t('hearings.reasonHint')}
        rows={3}
        dir="auto"
        error={errors.reason}
        {...form.register('reason')}
      />
      <ApiErrorAlert error={move.error} />
      <Button type="submit" size="lg" disabled={move.isPending} className="self-start">
        {move.isPending && <Spinner />}
        {t('hearings.saveMove')}
      </Button>
    </form>
  );
}
