import { TASK_STATUSES, type Task, type TaskStatus } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { useApiErrorMessage } from '@/components/form/errors';
import { Badge } from '@/components/ui/badge';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { useCourtDay } from '@/features/portal/when';
import { cn } from '@/lib/utils';
import { useUpdateTask } from '../api/tasks';
import { TaskDialog } from './TaskDialog';

function Row({ task, showCase }: { task: Task; showCase: boolean }) {
  const { t } = useTranslation();
  const courtDay = useCourtDay();
  const errorMessage = useApiErrorMessage();
  const update = useUpdateTask();

  return (
    // The Signal Rust edge repeats what the "Overdue" badge says, for scanning a long list.
    <li
      className={cn(
        'flex flex-col gap-2 border-s-4 border-s-transparent p-4 md:flex-row md:items-center md:justify-between md:gap-4 md:py-2',
        task.overdue && 'border-s-signal',
      )}
    >
      {/* Two lines for each task on a wide screen, so a week's work fits on one. */}
      <div className="flex min-w-0 flex-col gap-1 md:gap-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="type-body font-semibold wrap-anywhere" dir="auto">
            {task.title}
          </span>
          {task.overdue && <Badge variant="signal">{t('tasks.overdue')}</Badge>}
          {task.priority === 'high' && <Badge variant="warning">{t('tasks.highBadge')}</Badge>}
        </div>
        <p className="flex flex-wrap items-center gap-x-3 type-small text-muted-foreground">
          <span className={cn(task.overdue && 'font-semibold text-signal')}>
            {t('tasks.dueOn', { date: courtDay(task.dueDate) })}
          </span>
          <bdi>{task.assigneeName}</bdi>
          {showCase && (
            <Link
              to={`/app/cases/${task.caseId}?tab=tasks`}
              className="inline-block py-1 text-primary underline underline-offset-4"
            >
              <bdi>{task.caseNumber}</bdi> <bdi>{task.caseTitle}</bdi>
            </Link>
          )}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <NativeSelect
          aria-label={t('tasks.statusFor', { title: task.title })}
          value={task.status}
          disabled={update.isPending}
          onChange={(event) =>
            update.mutate(
              { id: task.id, changes: { status: event.target.value as TaskStatus } },
              {
                onSuccess: () => toast.success(t('tasks.saved')),
                onError: (error) => toast.error(errorMessage(error)),
              },
            )
          }
        >
          {TASK_STATUSES.map((status) => (
            <NativeSelectOption key={status} value={status}>
              {t(`tasks.status.${status}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <TaskDialog caseId={task.caseId} task={task} />
      </div>
    </li>
  );
}

export function TaskList({ tasks, showCase = false }: { tasks: Task[]; showCase?: boolean }) {
  return (
    <ul className="flex flex-col divide-y overflow-hidden rounded-xl border bg-card">
      {tasks.map((task) => (
        <Row key={task.id} task={task} showCase={showCase} />
      ))}
    </ul>
  );
}
