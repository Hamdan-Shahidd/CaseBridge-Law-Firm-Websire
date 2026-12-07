import { can, dateSchema } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { PageHeader } from '@/components/content/PageHeader';
import { QueryState } from '@/components/data/QueryState';
import { useAuth } from '@/features/auth/auth-context';
import { todayInPakistan } from '@/lib/dates';
import { usePageMeta } from '@/lib/seo';
import { useCalendar, useHearingFilters } from '../api/hearings';
import { CalendarControls, type CalendarChoice } from '../components/CalendarControls';
import { CalendarView } from '../components/CalendarView';
import type { HearingMode } from '../components/HearingActions';
import { HearingDialog } from '../components/HearingDialog';
import { periodOf } from '../when';

/** A phone is too narrow for a month, so it starts on one day. */
const firstMode = () => (window.innerWidth < 640 ? 'day' : 'month');

/** The view, date and filters live in the address, so coming back lands in the same place. */
function useChoice() {
  const [search, setSearch] = useSearchParams();
  const view = search.get('view');
  const date = dateSchema.safeParse(search.get('date'));
  const choice: CalendarChoice = {
    mode: view === 'day' || view === 'week' || view === 'month' ? view : firstMode(),
    date: date.success ? date.data : todayInPakistan(),
    lawyerId: search.get('lawyer') ?? '',
    court: search.get('court') ?? '',
  };
  const change = (changes: Partial<CalendarChoice>) => {
    const next = { ...choice, ...changes };
    const entries = {
      view: next.mode,
      date: next.date,
      lawyer: next.lawyerId,
      court: next.court,
    };
    setSearch(Object.fromEntries(Object.entries(entries).filter(([, value]) => value)), {
      replace: true,
    });
  };
  return [choice, change] as const;
}

export function CalendarPage() {
  const { t } = useTranslation();
  const auth = useAuth();
  const [choice, change] = useChoice();
  const { mode, date, lawyerId, court } = choice;
  const hearings = useCalendar({ ...periodOf(mode, date), lawyerId, court });
  const filters = useHearingFilters();
  const [open, setOpen] = useState<{ id: string; mode: HearingMode } | null>(null);
  const chosen = hearings.data?.find((hearing) => hearing.id === open?.id);
  const editable = auth.status === 'authenticated' && can(auth.user.role, 'hearings.write');
  usePageMeta({ title: t('hearings.calendar'), description: t('hearings.lead'), noIndex: true });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('hearings.calendar')} lead={t('hearings.lead')} />
      <CalendarControls
        choice={choice}
        choices={filters.data ?? { courts: [], lawyers: [] }}
        onChange={change}
      />
      <QueryState
        query={hearings}
        loadingLabel={t('hearings.loading')}
        errorMessage={t('hearings.loadFailed')}
      >
        {(data) => (
          <div className="flex flex-col gap-3">
            <p role="status" className="type-small text-muted-foreground">
              {data.length === 0
                ? t('hearings.nonePeriod')
                : t('hearings.count', { count: data.length })}
            </p>
            <CalendarView
              mode={mode}
              date={date}
              hearings={data}
              onOpen={(id) => setOpen({ id, mode: 'view' })}
            />
          </div>
        )}
      </QueryState>
      {open && chosen && (
        <HearingDialog
          hearing={chosen}
          mode={open.mode}
          editable={editable}
          setMode={(next) => setOpen({ id: chosen.id, mode: next })}
          close={() => setOpen(null)}
        />
      )}
    </div>
  );
}
