import { can, createArticleSchema, type AdminArticle } from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { NotFoundPage } from '@/app/NotFoundPage';
import { PageHeader } from '@/components/content/PageHeader';
import { QueryState } from '@/components/data/QueryState';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { applyApiFieldErrors, hasFieldErrors, useApiErrorMessage } from '@/components/form/errors';
import { FormField } from '@/components/form/FormField';
import { TextareaField } from '@/components/form/TextareaField';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/features/auth/auth-context';
import { ApiError } from '@/lib/api';
import { usePageMeta } from '@/lib/seo';
import { useAdminArticle, useSaveArticle, useSetArticlePublished } from '../api/admin';

const valuesOf = (article?: AdminArticle) => ({
  title: article?.title ?? '',
  slug: article?.slug ?? '',
  body: article?.body ?? '',
});

function Editor({ article }: { article?: AdminArticle }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const auth = useAuth();
  const errorMessage = useApiErrorMessage();
  const save = useSaveArticle(article?.id);
  const setPublished = useSetArticlePublished();
  const form = useForm({
    resolver: zodResolver(createArticleSchema),
    defaultValues: valuesOf(article),
  });
  const { errors, isDirty } = form.formState;
  const mayPublish = auth.status === 'authenticated' && can(auth.user.role, 'articles.publish');
  const isPublished = article?.status === 'published';
  const readOnly = isPublished && !mayPublish;
  const slugTaken = save.error instanceof ApiError && save.error.code === 'SLUG_TAKEN';

  const onSubmit = form.handleSubmit((values) => {
    save.mutate(values, {
      onSuccess: (saved) => {
        toast.success(t('content.saved', { name: saved.title }));
        form.reset(valuesOf(saved));
        if (!article) void navigate(`/app/articles/${saved.id}`, { replace: true });
      },
      onError: (error) => {
        if (error instanceof ApiError && error.code === 'SLUG_TAKEN') {
          form.setError('slug', { message: t('errors.SLUG_TAKEN') });
        } else {
          applyApiFieldErrors(error, form.setError, ['title', 'slug', 'body']);
        }
      },
    });
  });

  return (
    <div className="flex max-w-prose flex-col gap-6">
      <PageHeader title={article ? t('content.articles.editTitle') : t('content.articles.add')}>
        {article && (
          <Badge variant={isPublished ? 'success' : 'outline'}>
            {t(`content.status.${article.status}`)}
          </Badge>
        )}
      </PageHeader>

      {readOnly && (
        <Alert variant="info">
          <AlertDescription>{t('content.articles.readOnly')}</AlertDescription>
        </Alert>
      )}

      <form onSubmit={(event) => void onSubmit(event)} noValidate className="flex flex-col gap-5">
        <ApiErrorAlert
          error={save.error && !hasFieldErrors(save.error) && !slugTaken ? save.error : null}
        />
        <FieldGroup>
          <FormField
            label={t('content.articles.heading')}
            dir="auto"
            readOnly={readOnly}
            error={errors.title}
            {...form.register('title')}
          />
          <TextareaField
            label={t('content.articles.body')}
            description={t('content.articles.bodyHint')}
            rows={16}
            dir="auto"
            readOnly={readOnly}
            error={errors.body}
            {...form.register('body')}
          />
          <FormField
            label={t('common.optional', { label: t('content.slug') })}
            description={t('content.slugHint')}
            dir="ltr"
            autoCapitalize="none"
            readOnly={readOnly}
            error={errors.slug}
            {...form.register('slug')}
          />
        </FieldGroup>
        {!readOnly && (
          <Button type="submit" size="lg" disabled={save.isPending} className="self-start">
            {save.isPending && <Spinner />}
            {save.isPending
              ? t('common.saving')
              : isPublished
                ? t('common.save')
                : t('content.articles.saveDraft')}
          </Button>
        )}
      </form>

      {article && mayPublish && (
        <div className="flex flex-col items-start gap-2 border-t pt-4">
          <p className="type-small text-muted-foreground">
            {isDirty ? t('content.articles.saveFirst') : t('content.publicWarning')}
          </p>
          <Button
            variant="outline"
            disabled={isDirty || setPublished.isPending}
            onClick={() =>
              setPublished.mutate(
                { id: article.id, published: !isPublished },
                {
                  onSuccess: (saved) =>
                    toast.success(
                      saved.status === 'published'
                        ? t('content.published', { name: saved.title })
                        : t('content.unpublished', { name: saved.title }),
                    ),
                  onError: (error) => toast.error(errorMessage(error)),
                },
              )
            }
          >
            {isPublished ? t('content.unpublish') : t('content.publish')}
          </Button>
        </div>
      )}
      {article && !mayPublish && !isPublished && (
        <p className="type-small text-muted-foreground">{t('content.articles.adminPublishes')}</p>
      )}

      <Link
        to="/app/articles"
        className="self-start py-1 type-small text-primary underline underline-offset-4"
      >
        {t('content.articles.back')}
      </Link>
    </div>
  );
}

export function ArticleEditorPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const article = useAdminArticle(id);
  usePageMeta({
    title: t('content.articles.title'),
    description: t('content.articles.lead'),
    noIndex: true,
  });

  if (id === undefined) return <Editor key="new" />;
  if (article.error instanceof ApiError && article.error.status === 404) return <NotFoundPage />;

  return (
    <QueryState
      query={article}
      loadingLabel={t('public.updates.loading')}
      errorMessage={t('public.updates.loadFailed')}
    >
      {(data) => <Editor key={data.id} article={data} />}
    </QueryState>
  );
}
