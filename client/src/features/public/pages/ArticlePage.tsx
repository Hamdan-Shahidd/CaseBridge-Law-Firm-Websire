import type { PublicArticle } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { NotFoundPage } from '@/app/NotFoundPage';
import { Prose } from '@/components/content/Prose';
import { QueryState } from '@/components/data/QueryState';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ApiError } from '@/lib/api';
import { formatDate } from '@/lib/dates';
import { usePageMeta } from '@/lib/seo';
import { useArticle } from '../api/content';

function Content({ article }: { article: PublicArticle }) {
  const { t, i18n } = useTranslation();
  usePageMeta({ title: article.title, description: article.excerpt });

  return (
    <article className="flex flex-col gap-6">
      <header className="flex max-w-prose flex-col gap-2">
        <h1 className="type-title" dir="auto">
          {article.title}
        </h1>
        <p className="type-small text-muted-foreground">
          <time dateTime={article.publishedAt}>
            {formatDate(article.publishedAt, i18n.language)}
          </time>
        </p>
      </header>
      <Prose text={article.body} />
      <Alert variant="info" className="max-w-prose">
        <AlertDescription>{t('public.updates.notAdvice')}</AlertDescription>
      </Alert>
      <Link
        to="/legal-updates"
        className="self-start py-1 type-small text-primary underline underline-offset-4"
      >
        {t('public.updates.back')}
      </Link>
    </article>
  );
}

export function ArticlePage() {
  const { t } = useTranslation();
  const { slug = '' } = useParams();
  const article = useArticle(slug);

  if (article.error instanceof ApiError && article.error.status === 404) return <NotFoundPage />;

  return (
    <QueryState
      query={article}
      loadingLabel={t('public.updates.loading')}
      errorMessage={t('public.updates.loadFailed')}
    >
      {(data) => <Content article={data} />}
    </QueryState>
  );
}
