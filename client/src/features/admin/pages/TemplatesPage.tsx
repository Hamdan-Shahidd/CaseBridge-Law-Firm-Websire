import { updateTemplateSchema, type EmailTemplateView } from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useId } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { PageHeader } from '@/components/content/PageHeader';
import { QueryState } from '@/components/data/QueryState';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { applyApiFieldErrors, hasFieldErrors } from '@/components/form/errors';
import { FormField } from '@/components/form/FormField';
import { TextareaField } from '@/components/form/TextareaField';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { ConfirmButton } from '@/features/cases/components/ConfirmButton';
import { usePageMeta } from '@/lib/seo';
import { useTemplateChange, useTemplates } from '../api/admin';

const FIELDS = ['subject.en', 'body.en', 'subject.ur', 'body.ur'] as const;

type TemplateName = `templates.names.invite`;
const nameKey = (key: string) => `templates.names.${key}` as TemplateName;

function Words({ template }: { template: EmailTemplateView }) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="words-title" className="flex flex-col gap-2">
      <h2 id="words-title" className="type-subheading">
        {t('templates.words')}
      </h2>
      <p className="type-small text-muted-foreground">{t('templates.wordsHint')}</p>
      <ul className="flex flex-wrap gap-2">
        {template.variables.map((variable) => (
          <li key={variable.name}>
            <Badge variant={variable.required ? 'info' : 'outline'}>
              <bdi dir="ltr">{`{{${variable.name}}}`}</bdi>
              {variable.required && ` ${t('templates.required')}`}
            </Badge>
          </li>
        ))}
      </ul>
    </section>
  );
}

function TemplateForm({ template }: { template: EmailTemplateView }) {
  const { t } = useTranslation();
  const { save, reset } = useTemplateChange();
  const values = {
    subject: { en: template.subject.en, ur: template.subject.ur ?? '' },
    body: { en: template.body.en, ur: template.body.ur ?? '' },
  };
  // `values` follows the stored text, so restoring the original shows at once.
  const form = useForm({ resolver: zodResolver(updateTemplateSchema), values });
  const { errors } = form.formState;
  const onSubmit = form.handleSubmit((content) =>
    save.mutate(
      { key: template.key, content },
      {
        onSuccess: () => toast.success(t('templates.saved')),
        onError: (error) => applyApiFieldErrors(error, form.setError, FIELDS),
      },
    ),
  );

  return (
    <form
      onSubmit={(event) => void onSubmit(event)}
      noValidate
      className="flex max-w-prose flex-col gap-4"
    >
      <Words template={template} />
      <FormField
        label={t('templates.subject')}
        dir="ltr"
        error={errors.subject?.en}
        {...form.register('subject.en')}
      />
      <TextareaField
        label={t('templates.body')}
        rows={14}
        dir="ltr"
        error={errors.body?.en}
        {...form.register('body.en')}
      />
      <FormField
        label={t('templates.urduSubject')}
        description={t('templates.urduHint')}
        lang="ur"
        dir="rtl"
        error={errors.subject?.ur}
        {...form.register('subject.ur')}
      />
      <TextareaField
        label={t('templates.urduBody')}
        rows={8}
        lang="ur"
        dir="rtl"
        error={errors.body?.ur}
        {...form.register('body.ur')}
      />
      {!hasFieldErrors(save.error) && <ApiErrorAlert error={save.error} />}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="lg" disabled={save.isPending}>
          {save.isPending && <Spinner />}
          {t('templates.save')}
        </Button>
        {template.changed && (
          <ConfirmButton
            size="lg"
            label={t('templates.reset')}
            title={t('templates.resetTitle')}
            body={t('templates.resetBody')}
            confirm={t('templates.reset')}
            onConfirm={() =>
              reset.mutate(template.key, {
                onSuccess: () => toast.success(t('templates.restored')),
              })
            }
          />
        )}
      </div>
    </form>
  );
}

export function TemplatesPage() {
  const { t } = useTranslation();
  const templates = useTemplates();
  const [search, setSearch] = useSearchParams();
  const selectId = useId();
  usePageMeta({ title: t('templates.title'), description: t('templates.lead'), noIndex: true });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('templates.title')} lead={t('templates.lead')} />
      <QueryState
        query={templates}
        loadingLabel={t('templates.loading')}
        errorMessage={t('templates.loadFailed')}
      >
        {(data) => {
          const chosen =
            data.templates.find((x) => x.key === search.get('email')) ?? data.templates[0];
          if (!chosen) return null;
          return (
            <div className="flex flex-col gap-6">
              <Field className="max-w-sm">
                <FieldLabel htmlFor={selectId}>{t('templates.choose')}</FieldLabel>
                <NativeSelect
                  id={selectId}
                  className="w-full"
                  value={chosen.key}
                  onChange={(e) => setSearch({ email: e.target.value }, { replace: true })}
                >
                  {data.templates.map((template) => (
                    <NativeSelectOption key={template.key} value={template.key}>
                      {t(nameKey(template.key))}
                      {template.changed ? ` (${t('templates.edited')})` : ''}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
              <TemplateForm key={chosen.key} template={chosen} />
            </div>
          );
        }}
      </QueryState>
    </div>
  );
}
