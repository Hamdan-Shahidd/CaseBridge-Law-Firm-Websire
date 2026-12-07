import type { Task } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { TASKS_PER_PAGE, useTasks, type TaskFilters } from '../api/tasks';
import { TaskList } from './TaskList';

const overdueIn = (tasks: Task[]) => tasks.filter((task) => task.overdue).length;

/** The tasks matching some filters, with how many there are and how many are late. */
export function TasksView({
  filters,
  showCase,
  onPage,
}: {
  filters: TaskFilters;
  showCase?: boolean;
  onPage: (page: number) => void;
}) {
  const { t } = useTranslation();
  const tasks = useTasks(filters);

  return (
    <QueryState
      query={tasks}
      loadingLabel={t('tasks.loading')}
      errorMessage={t('tasks.loadFailed')}
      empty={{
        when: (data) => data.total === 0,
        title: t('tasks.emptyTitle'),
        description: t('tasks.emptyBody'),
      }}
    >
      {(data) => (
        <div className="flex flex-col gap-3">
          <p role="status" className="type-small text-muted-foreground">
            {t('tasks.count', { count: data.total })}
            {overdueIn(data.items) > 0 &&
              `, ${t('tasks.overdueCount', { count: overdueIn(data.items) })}`}
          </p>
          <TaskList tasks={data.items} {...(showCase && { showCase })} />
          <Pagination
            page={data.page}
            total={data.total}
            limit={TASKS_PER_PAGE}
            onChange={onPage}
          />
        </div>
      )}
    </QueryState>
  );
}
