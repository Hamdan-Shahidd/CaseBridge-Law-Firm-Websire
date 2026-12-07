import { TASK_DUE_FILTERS } from '@casebridge/shared';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { PageHeader } from '@/components/content/PageHeader';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { useAuth } from '@/features/auth/auth-context';
import { usePageMeta } from '@/lib/seo';
import { TasksView } from '../components/TasksView';

/**
 * Every task the person can reach. It opens on this week's work: a Lawyer's own, and for the
 * office staff everybody's, across all cases.
 */
export function TasksPage() {
  const { t } = useTranslation();
  const auth = useAuth();
  const [search, setSearch] = useSearchParams();
  const dueId = useId();
  const whoId = useId();
  const doneId = useId();
  usePageMeta({ title: t('tasks.title'), description: t('tasks.lead'), noIndex: true });

  const due = TASK_DUE_FILTERS.find((value) => value === search.get('due')) ?? 'week';
  const lawyer = auth.status === 'authenticated' && auth.user.role === 'lawyer';
  const who = search.get('who') ?? (lawyer ? 'me' : 'anyone');
  const done = search.get('done') === 'true';
  const page = Number(search.get('page')) || 1;

  /** A new filter starts again at the first page. */
  const set = (changes: Record<string, string>) => {
    const next = new URLSearchParams(search);
    next.delete('page');
    for (const [name, value] of Object.entries(changes)) next.set(name, value);
    setSearch(next, { replace: true });
  };

  return (
    <div className="flex flex-col gap-4">
      {/* No summary line here: the list should start as high as it can. */}
      <PageHeader title={t('tasks.title')} />
      <div className="flex flex-wrap items-end gap-4">
        <Field className="w-auto">
          <FieldLabel htmlFor={dueId}>{t('tasks.show')}</FieldLabel>
          <NativeSelect id={dueId} value={due} onChange={(e) => set({ due: e.target.value })}>
            {TASK_DUE_FILTERS.map((value) => (
              <NativeSelectOption key={value} value={value}>
                {t(`tasks.due.${value}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field className="w-auto">
          <FieldLabel htmlFor={whoId}>{t('tasks.whose')}</FieldLabel>
          <NativeSelect id={whoId} value={who} onChange={(e) => set({ who: e.target.value })}>
            <NativeSelectOption value="me">{t('tasks.mine')}</NativeSelectOption>
            <NativeSelectOption value="anyone">{t('tasks.everyone')}</NativeSelectOption>
          </NativeSelect>
        </Field>
        {due !== 'overdue' && (
          <Field orientation="horizontal" className="w-auto pb-2">
            <Checkbox
              id={doneId}
              checked={done}
              onCheckedChange={(checked) => set({ done: String(checked === true) })}
            />
            <FieldLabel htmlFor={doneId}>{t('tasks.includeDone')}</FieldLabel>
          </Field>
        )}
      </div>
      <TasksView
        showCase
        filters={{ due, mine: who === 'me', status: done ? 'all' : 'open', page }}
        onPage={(next) => set({ page: String(next) })}
      />
    </div>
  );
}
