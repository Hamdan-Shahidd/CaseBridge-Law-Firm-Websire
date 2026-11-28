import {
  availabilitySchema,
  CONSULTATION_MODES,
  SLOT_LENGTHS,
  type AvailabilitySettings,
} from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState } from 'react';
import {
  useController,
  useFieldArray,
  useForm,
  type Control,
  type FieldError as FormError,
  type UseFormRegister,
} from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { z } from 'zod';
import { PageHeader } from '@/components/content/PageHeader';
import { QueryState } from '@/components/data/QueryState';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { applyApiFieldErrors, hasFieldErrors, useErrorText } from '@/components/form/errors';
import { FormField } from '@/components/form/FormField';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/features/auth/auth-context';
import { formatDay, todayInPakistan } from '@/lib/dates';
import { usePageMeta } from '@/lib/seo';
import { useAvailability, useAvailabilityLawyers, useSaveAvailability } from '../api/team';

type FormValues = z.input<typeof availabilitySchema>;

const DAYS = [1, 2, 3, 4, 5, 6, 7] as const;

const TIMES = Array.from({ length: 48 }, (_, index) => {
  const hours = String(Math.floor(index / 2)).padStart(2, '0');
  return `${hours}:${index % 2 === 0 ? '00' : '30'}`;
});

interface RangesProps {
  name: 'weeklyHours' | 'breaks';
  title: string;
  addLabel: string;
  initial: { start: string; end: string };
  control: Control<FormValues>;
  register: UseFormRegister<FormValues>;
  errors: unknown;
}

type RangeErrors = ({ start?: FormError; end?: FormError } | undefined)[] | undefined;

/** Rows of "day, from, to", used for both working hours and breaks. */
function Ranges({ name, title, addLabel, initial, control, register, errors }: RangesProps) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const id = useId();
  const { fields, append, remove } = useFieldArray({ control, name });
  const rowErrors = errors as RangeErrors;

  return (
    <FieldSet>
      <FieldLegend>{title}</FieldLegend>
      {fields.length === 0 && (
        <p className="type-small text-muted-foreground">{t('availability.none')}</p>
      )}
      <ul className="flex flex-col gap-3">
        {fields.map((field, index) => {
          const error = rowErrors?.[index]?.start ?? rowErrors?.[index]?.end;
          const row = t('availability.row', { title, number: index + 1 });
          return (
            <li key={field.id} className="flex flex-col gap-1">
              <div
                role="group"
                aria-label={row}
                className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-lg border bg-card p-3 sm:flex sm:flex-wrap"
              >
                <Field className="col-span-3 sm:w-40">
                  <FieldLabel htmlFor={`${id}-${index}-day`}>{t('availability.day')}</FieldLabel>
                  <NativeSelect
                    id={`${id}-${index}-day`}
                    className="w-full"
                    {...register(`${name}.${index}.day`)}
                  >
                    {DAYS.map((day) => (
                      <NativeSelectOption key={day} value={day}>
                        {t(`availability.days.${day}`)}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>
                {(['start', 'end'] as const).map((edge) => (
                  <Field key={edge} className="sm:w-24">
                    <FieldLabel htmlFor={`${id}-${index}-${edge}`}>
                      {t(`availability.${edge}`)}
                    </FieldLabel>
                    <NativeSelect
                      id={`${id}-${index}-${edge}`}
                      className="w-full type-figures"
                      aria-invalid={rowErrors?.[index]?.[edge] ? true : undefined}
                      {...register(`${name}.${index}.${edge}`)}
                    >
                      {TIMES.map((time) => (
                        <NativeSelectOption key={time} value={time}>
                          {time}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </Field>
                ))}
                <Button
                  type="button"
                  variant="destructive-soft"
                  aria-label={t('availability.removeRow', { row })}
                  onClick={() => remove(index)}
                >
                  {t('availability.remove')}
                </Button>
              </div>
              {error && <FieldError>{errorText(error.message)}</FieldError>}
            </li>
          );
        })}
      </ul>
      <Button
        type="button"
        variant="outline"
        className="self-start"
        onClick={() => {
          // The next weekday after the last row, so a whole week is quick to enter.
          const previous = Number(fields.at(-1)?.day ?? 0);
          append({ day: previous >= 7 ? 1 : previous + 1, ...initial });
        }}
      >
        {addLabel}
      </Button>
    </FieldSet>
  );
}

function DaysOff({ control }: { control: Control<FormValues> }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const { field } = useController({ control, name: 'daysOff' });
  const [value, setValue] = useState('');
  const dates = field.value ?? [];

  return (
    <FieldSet>
      <FieldLegend>{t('availability.daysOff')}</FieldLegend>
      <ul className="flex flex-col gap-2">
        {dates.map((date) => {
          const label = formatDay(`${date}T07:00:00Z`, i18n.language);
          return (
            <li key={date} className="flex flex-wrap items-center gap-3">
              <span>{label}</span>
              <Button
                type="button"
                size="sm"
                variant="destructive-soft"
                aria-label={t('availability.removeRow', { row: label })}
                onClick={() => field.onChange(dates.filter((other) => other !== date))}
              >
                {t('availability.remove')}
              </Button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-end gap-2">
        <Field className="w-48">
          <FieldLabel htmlFor={id}>{t('availability.dayOffDate')}</FieldLabel>
          <Input
            id={id}
            type="date"
            dir="ltr"
            min={todayInPakistan()}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        </Field>
        <Button
          type="button"
          variant="outline"
          disabled={!value}
          onClick={() => {
            field.onChange([...new Set([...dates, value])].sort());
            setValue('');
          }}
        >
          {t('availability.addDayOff')}
        </Button>
      </div>
    </FieldSet>
  );
}

function AvailabilityForm({ settings }: { settings: AvailabilitySettings }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const lengthId = useId();
  const modeId = useId();
  const save = useSaveAvailability(settings.lawyerId);
  const form = useForm({
    resolver: zodResolver(availabilitySchema),
    defaultValues: {
      slotMinutes: settings.slotMinutes,
      weeklyHours: settings.weeklyHours,
      breaks: settings.breaks,
      daysOff: settings.daysOff,
      modes: settings.modes,
      meetingUrl: settings.meetingUrl ?? '',
    } as FormValues,
  });
  const { errors } = form.formState;
  const modes = useController({ control: form.control, name: 'modes' }).field;
  const control = form.control as unknown as Control<FormValues>;

  const onSubmit = form.handleSubmit((values) => {
    save.mutate(values, {
      onSuccess: () => toast.success(t('availability.saved', { name: settings.lawyerName })),
      onError: (error) => applyApiFieldErrors(error, form.setError, ['meetingUrl', 'modes']),
    });
  });

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="flex flex-col gap-8">
      <ApiErrorAlert error={save.error && !hasFieldErrors(save.error) ? save.error : null} />
      <Field className="w-48">
        <FieldLabel htmlFor={lengthId}>{t('availability.slotLength')}</FieldLabel>
        <NativeSelect id={lengthId} className="w-full" {...form.register('slotMinutes')}>
          {SLOT_LENGTHS.map((minutes) => (
            <NativeSelectOption key={minutes} value={minutes}>
              {t('availability.minutes', { count: minutes })}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>

      <Ranges
        name="weeklyHours"
        title={t('availability.hours')}
        addLabel={t('availability.addHours')}
        initial={{ start: '09:00', end: '17:00' }}
        control={control}
        register={form.register}
        errors={errors.weeklyHours}
      />
      <Ranges
        name="breaks"
        title={t('availability.breaks')}
        addLabel={t('availability.addBreak')}
        initial={{ start: '13:00', end: '14:00' }}
        control={control}
        register={form.register}
        errors={errors.breaks}
      />
      <DaysOff control={control} />

      <FieldSet>
        <FieldLegend>{t('availability.modes')}</FieldLegend>
        {CONSULTATION_MODES.map((mode) => (
          <Field key={mode} orientation="horizontal">
            <Checkbox
              id={`${modeId}-${mode}`}
              checked={modes.value?.includes(mode) ?? false}
              onCheckedChange={(checked) =>
                modes.onChange(
                  checked === true
                    ? [...(modes.value ?? []), mode]
                    : (modes.value ?? []).filter((other) => other !== mode),
                )
              }
            />
            <FieldLabel htmlFor={`${modeId}-${mode}`}>{t(`booking.mode.${mode}`)}</FieldLabel>
          </Field>
        ))}
        {errors.modes && <FieldError>{errorText(errors.modes.message)}</FieldError>}
        <FormField
          label={t('common.optional', { label: t('availability.meetingUrl') })}
          description={t('availability.meetingUrlHint')}
          type="url"
          inputMode="url"
          error={errors.meetingUrl}
          {...form.register('meetingUrl')}
        />
        <FieldDescription>{t('availability.existing')}</FieldDescription>
      </FieldSet>

      <Button type="submit" size="lg" disabled={save.isPending} className="self-start">
        {save.isPending && <Spinner />}
        {save.isPending ? t('common.saving') : t('availability.save')}
      </Button>
    </form>
  );
}

function LawyerAvailability({ lawyerId }: { lawyerId: string }) {
  const { t } = useTranslation();
  const settings = useAvailability(lawyerId);

  return (
    <QueryState
      query={settings}
      loadingLabel={t('availability.loading')}
      errorMessage={t('availability.loadFailed')}
    >
      {(data) => <AvailabilityForm key={data.lawyerId} settings={data} />}
    </QueryState>
  );
}

export function AvailabilityPage() {
  const { t } = useTranslation();
  const auth = useAuth();
  const selectId = useId();
  const lawyers = useAvailabilityLawyers();
  const [chosen, setChosen] = useState('');
  const isLawyer = auth.status === 'authenticated' && auth.user.role === 'lawyer';
  usePageMeta({
    title: t('availability.title'),
    description: t('availability.lead'),
    noIndex: true,
  });

  return (
    <div className="flex max-w-prose flex-col gap-6">
      <PageHeader title={t('availability.title')} lead={t('availability.lead')} />
      <QueryState
        query={lawyers}
        loadingLabel={t('lawyers.loading')}
        errorMessage={t('lawyers.loadFailed')}
        empty={{
          when: (data) => data.length === 0,
          title: t('lawyers.emptyTitle'),
          description: t('availability.noLawyers'),
        }}
      >
        {(data) => {
          const lawyerId = isLawyer ? (data[0]?.id ?? '') : chosen;
          return (
            <div className="flex flex-col gap-6">
              {!isLawyer && (
                <Field className="sm:w-72">
                  <FieldLabel htmlFor={selectId}>{t('availability.lawyer')}</FieldLabel>
                  <NativeSelect
                    id={selectId}
                    className="w-full"
                    value={chosen}
                    onChange={(event) => setChosen(event.target.value)}
                  >
                    <NativeSelectOption value="">{t('public.contact.choose')}</NativeSelectOption>
                    {data.map((lawyer) => (
                      <NativeSelectOption key={lawyer.id} value={lawyer.id}>
                        {lawyer.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>
              )}
              {lawyerId && <LawyerAvailability key={lawyerId} lawyerId={lawyerId} />}
            </div>
          );
        }}
      </QueryState>
    </div>
  );
}
