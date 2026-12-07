import { createCaseEventSchema, MANUAL_EVENT_TYPES } from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState } from 'react';
import { useController, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { z } from 'zod';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { FormField } from '@/components/form/FormField';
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
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { todayInPakistan } from '@/lib/dates';
import { useAddEvent } from '../api/cases';

type Values = z.input<typeof createCaseEventSchema>;

function EventForm({ caseId, done }: { caseId: string; done: () => void }) {
  const { t } = useTranslation();
  const add = useAddEvent(caseId);
  const typeId = useId();
  const shownId = useId();
  const form = useForm({
    resolver: zodResolver(createCaseEventSchema),
    defaultValues: {
      type: 'filed',
      title: '',
      date: todayInPakistan(),
      visibleToClient: false,
    } as Values,
  });
  const { errors } = form.formState;
  const shown = useController({ control: form.control, name: 'visibleToClient' }).field;
  const onSubmit = form.handleSubmit((values) =>
    add.mutate(values, {
      onSuccess: () => {
        toast.success(t('cases.timeline.added'));
        done();
      },
    }),
  );

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="flex flex-col gap-4">
      <Field>
        <FieldLabel htmlFor={typeId}>{t('cases.timeline.what')}</FieldLabel>
        <NativeSelect id={typeId} className="w-full" {...form.register('type')}>
          {MANUAL_EVENT_TYPES.map((type) => (
            <NativeSelectOption key={type} value={type}>
              {t(`cases.timeline.types.${type}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <FormField
        label={t('cases.timeline.title')}
        dir="auto"
        error={errors.title}
        {...form.register('title')}
      />
      <FormField
        label={t('cases.timeline.date')}
        type="date"
        dir="ltr"
        error={errors.date}
        {...form.register('date')}
      />
      <Field orientation="horizontal">
        <Checkbox
          id={shownId}
          checked={shown.value === true}
          onCheckedChange={(checked) => shown.onChange(checked === true)}
        />
        <FieldLabel htmlFor={shownId}>{t('cases.timeline.showToClient')}</FieldLabel>
      </Field>
      <FieldDescription>{t('cases.timeline.showToClientHint')}</FieldDescription>
      <ApiErrorAlert error={add.error} />
      <Button type="submit" size="lg" disabled={add.isPending} className="self-start">
        {add.isPending && <Spinner />}
        {t('cases.timeline.save')}
      </Button>
    </form>
  );
}

export function AddEventDialog({ caseId }: { caseId: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="self-start">{t('cases.timeline.add')}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('cases.timeline.add')}</DialogTitle>
          <DialogDescription>{t('cases.timeline.addHint')}</DialogDescription>
        </DialogHeader>
        <EventForm caseId={caseId} done={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
