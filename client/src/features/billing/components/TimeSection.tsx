import {
  timeEntryInputSchema,
  type CreateTimeEntry,
  type TimeEntry,
  type TimeEntryInput,
} from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState } from 'react';
import { useController, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { firstError, useApiErrorMessage } from '@/components/form/errors';
import { FormField } from '@/components/form/FormField';
import { TextareaField } from '@/components/form/TextareaField';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { ConfirmButton } from '@/features/cases/components/ConfirmButton';
import { todayInPakistan } from '@/lib/dates';
import { BILLING_PAGE_SIZE, useAddTime, useRemoveTime, useTimeEntries } from '../api/billing';
import { calendarDay, hoursAndMinutes } from './dates';

function TimeForm({ caseId, onDone }: { caseId: string; onDone: () => void }) {
  const { t } = useTranslation();
  const add = useAddTime(caseId);
  const billableId = useId();
  const form = useForm<TimeEntryInput, unknown, CreateTimeEntry>({
    resolver: zodResolver(timeEntryInputSchema),
    defaultValues: { date: todayInPakistan(), minutes: '', description: '', billable: true },
  });
  const billable = useController({ control: form.control, name: 'billable' }).field;
  const { errors } = form.formState;
  const submit = form.handleSubmit((values) =>
    add.mutate(values, {
      onSuccess: () => {
        toast.success(t('billing.saved'));
        onDone();
      },
    }),
  );

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      <FormField
        label={t('billing.date')}
        type="date"
        max={todayInPakistan()}
        error={errors.date}
        {...form.register('date')}
      />
      <FormField
        label={t('billing.minutes')}
        type="number"
        min={1}
        max={1440}
        error={firstError(errors.minutes)}
        {...form.register('minutes')}
      />
      <TextareaField
        label={t('billing.description')}
        dir="auto"
        rows={3}
        error={errors.description}
        {...form.register('description')}
      />
      <Field orientation="horizontal">
        <Checkbox
          id={billableId}
          checked={billable.value ?? true}
          onCheckedChange={(value) => billable.onChange(value === true)}
        />
        <FieldLabel htmlFor={billableId}>{t('billing.billable')}</FieldLabel>
      </Field>
      {add.isError && <ApiErrorAlert error={add.error} />}
      <Button type="submit" className="self-start" disabled={add.isPending}>
        {add.isPending && <Spinner />}
        {t('billing.save')}
      </Button>
    </form>
  );
}

function Entry({ entry }: { entry: TimeEntry }) {
  const { t, i18n } = useTranslation();
  const remove = useRemoveTime();
  const errorMessage = useApiErrorMessage();

  return (
    <li className="flex flex-wrap items-start gap-3 p-4">
      <div className="me-auto flex min-w-0 flex-col gap-1">
        <span className="type-body wrap-anywhere" dir="auto">
          {entry.description}
        </span>
        <span className="type-caption text-muted-foreground">
          {calendarDay(entry.date, i18n.language)} · <bdi>{entry.userName}</bdi>
        </span>
      </div>
      <bdi dir="ltr" className="type-figures font-semibold">
        {hoursAndMinutes(entry.minutes)}
      </bdi>
      {!entry.billable ? (
        <Badge variant="outline">{t('billing.notBillable')}</Badge>
      ) : entry.invoice === null ? (
        <Badge variant="warning">{t('billing.unbilled')}</Badge>
      ) : (
        <Badge variant="success">
          {entry.invoice === 'draft'
            ? t('billing.onDraft')
            : t('billing.onInvoice', { number: entry.invoice })}
        </Badge>
      )}
      {entry.canChange && (
        <ConfirmButton
          label={t('billing.remove')}
          title={t('billing.removeTitle')}
          body={t('billing.removeBody')}
          confirm={t('billing.remove')}
          disabled={remove.isPending}
          onConfirm={() =>
            remove.mutate(entry.id, {
              onSuccess: () => toast.success(t('billing.removed')),
              onError: (error) => toast.error(errorMessage(error)),
            })
          }
        />
      )}
    </li>
  );
}

export function TimeSection({ caseId, editable }: { caseId: string; editable: boolean }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const entries = useTimeEntries(caseId, page);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="type-heading">{t('billing.time')}</h2>
      {editable && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button variant="outline" className="self-start">
              {t('billing.logTime')}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t('billing.logTitle')}</DialogTitle>
              <DialogDescription>{t('billing.logBody')}</DialogDescription>
            </DialogHeader>
            <TimeForm caseId={caseId} onDone={() => setOpen(false)} />
          </DialogContent>
        </Dialog>
      )}
      <QueryState
        query={entries}
        loadingLabel={t('billing.timeLoading')}
        errorMessage={t('billing.timeFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('billing.timeEmptyTitle'),
          description: t('billing.timeEmpty'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <ul className="flex flex-col divide-y rounded-xl border bg-card">
              {data.items.map((entry) => (
                <Entry key={entry.id} entry={entry} />
              ))}
            </ul>
            <Pagination
              page={data.page}
              total={data.total}
              limit={BILLING_PAGE_SIZE}
              onChange={setPage}
            />
          </div>
        )}
      </QueryState>
    </section>
  );
}
