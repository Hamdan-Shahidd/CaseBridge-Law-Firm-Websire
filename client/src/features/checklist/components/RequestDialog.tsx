import {
  createDocumentRequestSchema,
  MAX_CHECKLIST_ITEMS,
  type CaseDetail,
  type CreateDocumentRequestInput,
} from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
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
import { Field, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { todayInPakistan } from '@/lib/dates';
import { useCreateRequest } from '../api/checklist';

function RequestForm({ record, done }: { record: CaseDetail; done: () => void }) {
  const { t } = useTranslation();
  const create = useCreateRequest(record.id);
  const clientId = useId();
  const form = useForm({
    resolver: zodResolver(createDocumentRequestSchema),
    defaultValues: {
      clientId: record.clients[0]?.id ?? '',
      items: [{ label: '' }],
      dueDate: '',
    } as CreateDocumentRequestInput,
  });
  const items = useFieldArray({ control: form.control, name: 'items' });
  const { errors } = form.formState;
  const onSubmit = form.handleSubmit((values) =>
    create.mutate(values, {
      onSuccess: () => {
        toast.success(t('checklist.requested'));
        done();
      },
    }),
  );

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="flex flex-col gap-4">
      {record.clients.length > 1 && (
        <Field>
          <FieldLabel htmlFor={clientId}>{t('checklist.client')}</FieldLabel>
          <NativeSelect id={clientId} className="w-full" {...form.register('clientId')}>
            {record.clients.map((client) => (
              <NativeSelectOption key={client.id} value={client.id}>
                {client.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      )}
      {items.fields.map((field, index) => (
        <div key={field.id} className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <FormField
              label={t('checklist.item', { number: index + 1 })}
              {...(index === 0 && { description: t('checklist.itemHint') })}
              dir="auto"
              error={errors.items?.[index]?.label}
              {...form.register(`items.${index}.label`)}
            />
          </div>
          {items.fields.length > 1 && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="mt-6"
              aria-label={t('checklist.removeItem', { number: index + 1 })}
              onClick={() => items.remove(index)}
            >
              <X aria-hidden="true" />
            </Button>
          )}
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        className="self-start"
        disabled={items.fields.length >= MAX_CHECKLIST_ITEMS}
        onClick={() => items.append({ label: '' })}
      >
        {t('checklist.addItem')}
      </Button>
      <FormField
        label={t('common.optional', { label: t('checklist.dueDate') })}
        type="date"
        dir="ltr"
        min={todayInPakistan()}
        error={errors.dueDate}
        {...form.register('dueDate')}
      />
      <ApiErrorAlert error={create.error} />
      <Button type="submit" size="lg" disabled={create.isPending} className="self-start">
        {create.isPending && <Spinner />}
        {t('checklist.send')}
      </Button>
    </form>
  );
}

export function RequestDialog({ record }: { record: CaseDetail }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="self-start">{t('checklist.request')}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('checklist.request')}</DialogTitle>
          <DialogDescription>{t('checklist.requestHint')}</DialogDescription>
        </DialogHeader>
        <RequestForm record={record} done={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
