import {
  createTaskSchema,
  TASK_PRIORITIES,
  type CreateTaskInput,
  type Task,
} from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { useErrorText } from '@/components/form/errors';
import { FormField } from '@/components/form/FormField';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { todayInPakistan } from '@/lib/dates';
import { useAssignees, useCreateTask, useUpdateTask } from '../api/tasks';

/** Adding a task to a case, or changing one. */
function TaskForm({ caseId, task, done }: { caseId: string; task?: Task; done: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const people = useAssignees(caseId);
  const create = useCreateTask(caseId);
  const update = useUpdateTask();
  const assigneeId = useId();
  const priorityId = useId();
  const form = useForm({
    resolver: zodResolver(createTaskSchema),
    defaultValues: {
      title: task?.title ?? '',
      assigneeId: task?.assigneeId ?? '',
      dueDate: task?.dueDate ?? todayInPakistan(),
      priority: task?.priority ?? 'normal',
    } as CreateTaskInput,
  });
  const { errors } = form.formState;
  const saving = create.isPending || update.isPending;
  const finished = (message: 'tasks.added' | 'tasks.saved') => () => {
    toast.success(t(message));
    done();
  };
  const onSubmit = form.handleSubmit((values) => {
    if (task) {
      update.mutate({ id: task.id, changes: values }, { onSuccess: finished('tasks.saved') });
    } else create.mutate(values, { onSuccess: finished('tasks.added') });
  });

  // The choices must be there before the form, or the current assignee cannot be selected.
  if (!people.data) return <Spinner />;

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="flex flex-col gap-4">
      <FormField
        label={t('tasks.task')}
        dir="auto"
        error={errors.title}
        {...form.register('title')}
      />
      <Field data-invalid={errors.assigneeId ? true : undefined}>
        <FieldLabel htmlFor={assigneeId}>{t('tasks.assignee')}</FieldLabel>
        <NativeSelect id={assigneeId} className="w-full" {...form.register('assigneeId')}>
          <NativeSelectOption value="">{t('tasks.choose')}</NativeSelectOption>
          {people.data.people.map((person) => (
            <NativeSelectOption key={person.id} value={person.id}>
              {person.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {errors.assigneeId && <FieldError>{errorText('validation.required')}</FieldError>}
      </Field>
      <FormField
        label={t('tasks.dueDate')}
        type="date"
        dir="ltr"
        error={errors.dueDate}
        {...form.register('dueDate')}
      />
      <Field>
        <FieldLabel htmlFor={priorityId}>{t('tasks.priorityLabel')}</FieldLabel>
        <NativeSelect id={priorityId} className="w-full" {...form.register('priority')}>
          {TASK_PRIORITIES.map((priority) => (
            <NativeSelectOption key={priority} value={priority}>
              {t(`tasks.priority.${priority}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <ApiErrorAlert error={create.error ?? update.error} />
      <Button type="submit" size="lg" disabled={saving} className="self-start">
        {saving && <Spinner />}
        {t('tasks.save')}
      </Button>
    </form>
  );
}

export function TaskDialog({ caseId, task }: { caseId: string; task?: Task }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {task ? (
          <Button
            size="sm"
            variant="outline"
            aria-label={t('tasks.editNamed', { title: task.title })}
          >
            {t('tasks.edit')}
          </Button>
        ) : (
          <Button className="self-start">{t('tasks.add')}</Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t(task ? 'tasks.edit' : 'tasks.add')}</DialogTitle>
          <DialogDescription>{t(task ? 'tasks.editHint' : 'tasks.addHint')}</DialogDescription>
        </DialogHeader>
        <TaskForm caseId={caseId} {...(task && { task })} done={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
