import type { HearingFilters } from '@casebridge/shared';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { useAuth } from '@/features/auth/auth-context';
import { todayInPakistan } from '@/lib/dates';
import { periodTitle, step, type CalendarMode } from '../when';

const MODES = ['day', 'week', 'month'] as const;

export interface CalendarChoice {
  mode: CalendarMode;
  date: string;
  lawyerId: string;
  court: string;
}

/** The view, the period and the filters. */
export function CalendarControls({
  choice,
  choices,
  onChange,
}: {
  choice: CalendarChoice;
  /** Empty until loaded, or if loading failed: the calendar still works without them. */
  choices: HearingFilters;
  onChange: (changes: Partial<CalendarChoice>) => void;
}) {
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const lawyerId = useId();
  const courtId = useId();
  const { mode, date } = choice;
  // A Lawyer sees only their own cases, so there is no lawyer to choose.
  const mayChooseLawyer = auth.status === 'authenticated' && auth.user.role !== 'lawyer';

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {mayChooseLawyer && (
          <Field>
            <FieldLabel htmlFor={lawyerId}>{t('cases.lawyer')}</FieldLabel>
            <NativeSelect
              id={lawyerId}
              className="w-full"
              value={choice.lawyerId}
              onChange={(event) => onChange({ lawyerId: event.target.value })}
            >
              <NativeSelectOption value="">{t('cases.anyLawyer')}</NativeSelectOption>
              {choices.lawyers.map((lawyer) => (
                <NativeSelectOption key={lawyer.id} value={lawyer.id}>
                  {lawyer.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor={courtId}>{t('intakes.court')}</FieldLabel>
          <NativeSelect
            id={courtId}
            className="w-full"
            value={choice.court}
            onChange={(event) => onChange({ court: event.target.value })}
          >
            <NativeSelectOption value="">{t('cases.anyCourt')}</NativeSelectOption>
            {choices.courts.map((court) => (
              <NativeSelectOption key={court} value={court}>
                {court}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label={t('hearings.view')} className="flex gap-1">
          {MODES.map((option) => (
            <Button
              key={option}
              variant={mode === option ? 'default' : 'outline'}
              aria-pressed={mode === option}
              onClick={() => onChange({ mode: option })}
            >
              {t(`hearings.modes.${option}`)}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            aria-label={t(`hearings.previous.${mode}`)}
            onClick={() => onChange({ date: step(mode, date, -1) })}
          >
            <ChevronLeftIcon className="rtl:rotate-180" />
          </Button>
          <Button variant="outline" onClick={() => onChange({ date: todayInPakistan() })}>
            {t('hearings.today')}
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label={t(`hearings.next.${mode}`)}
            onClick={() => onChange({ date: step(mode, date, 1) })}
          >
            <ChevronRightIcon className="rtl:rotate-180" />
          </Button>
        </div>
      </div>
      <h2 className="type-heading" aria-live="polite">
        {periodTitle(mode, date, i18n.language)}
      </h2>
    </div>
  );
}
