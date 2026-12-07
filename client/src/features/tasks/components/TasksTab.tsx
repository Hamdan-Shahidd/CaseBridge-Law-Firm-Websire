import { can, type CaseDetail } from '@casebridge/shared';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldLabel } from '@/components/ui/field';
import { useAuth } from '@/features/auth/auth-context';
import { TaskDialog } from './TaskDialog';
import { TasksView } from './TasksView';

export function TasksTab({ record }: { record: CaseDetail }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const doneId = useId();
  const [done, setDone] = useState(false);
  const [page, setPage] = useState(1);
  const editable =
    record.isActive && auth.status === 'authenticated' && can(auth.user.role, 'tasks.write');

  return (
    <div className="flex flex-col gap-4">
      {editable && <TaskDialog caseId={record.id} />}
      <Field orientation="horizontal">
        <Checkbox
          id={doneId}
          checked={done}
          onCheckedChange={(checked) => {
            setDone(checked === true);
            setPage(1);
          }}
        />
        <FieldLabel htmlFor={doneId}>{t('tasks.includeDone')}</FieldLabel>
      </Field>
      <TasksView
        filters={{
          caseId: record.id,
          mine: false,
          due: 'all',
          status: done ? 'all' : 'open',
          page,
        }}
        onPage={setPage}
      />
    </div>
  );
}
