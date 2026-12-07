import { zodResolver } from '@hookform/resolvers/zod';
import { askPersonSchema, type AskPerson, type AskPersonInput } from '@casebridge/shared';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { FormField } from '@/components/form/FormField';
import { TextareaField } from '@/components/form/TextareaField';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useAskPerson } from '../api/chat';

export function AskPersonForm({
  sessionId,
  onSent,
  onBack,
}: {
  sessionId: string;
  onSent: () => void;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const ask = useAskPerson(sessionId);
  const form = useForm<AskPersonInput, unknown, AskPerson>({
    resolver: zodResolver(askPersonSchema),
    defaultValues: { name: '', email: '', phone: '', message: '' },
  });
  const { errors } = form.formState;
  const submit = form.handleSubmit((values) => ask.mutate(values, { onSuccess: onSent }));

  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-4 overflow-y-auto px-4 pb-4"
    >
      <h2 className="type-subheading">{t('chat.askTitle')}</h2>
      <FormField
        label={t('chat.name')}
        dir="auto"
        autoComplete="name"
        error={errors.name}
        {...form.register('name')}
      />
      <FormField
        label={t('chat.email')}
        type="email"
        autoComplete="email"
        error={errors.email}
        {...form.register('email')}
      />
      <FormField
        label={t('chat.phone')}
        type="tel"
        autoComplete="tel"
        error={errors.phone}
        {...form.register('phone')}
      />
      <TextareaField
        label={t('chat.message')}
        dir="auto"
        rows={3}
        error={errors.message}
        {...form.register('message')}
      />
      {ask.isError && <ApiErrorAlert error={ask.error} />}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="lg" disabled={ask.isPending}>
          {ask.isPending && <Spinner />}
          {t('chat.askSend')}
        </Button>
        <Button type="button" size="lg" variant="outline" onClick={onBack}>
          {t('chat.back')}
        </Button>
      </div>
    </form>
  );
}
