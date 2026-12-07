import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { useFirm } from '@/features/settings/api/settings';
import { usePageMeta } from '@/lib/seo';
import { useArticles } from '../api/content';
import { ArticleList } from '../components/ArticleList';
import { PublicHeader } from '../components/PublicHeader';

const PER_PAGE = 10;

export function ArticlesPage() {
  const firm = useFirm();
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const articles = useArticles(page, PER_PAGE);
  usePageMeta({
    title: t('public.updates.title'),
    description: t('public.updates.metaDescription', { firm: firm.name }),
  });

  return (
    <div className="flex flex-col gap-8">
      <PublicHeader title={t('public.updates.title')} lead={t('public.updates.lead')} />
      <QueryState
        query={articles}
        loadingLabel={t('public.updates.loading')}
        errorMessage={t('public.updates.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('public.updates.emptyTitle'),
          description: t('public.updates.empty'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <ArticleList articles={data.items} heading="h2" />
            <Pagination page={data.page} total={data.total} limit={PER_PAGE} onChange={setPage} />
          </div>
        )}
      </QueryState>
    </div>
  );
}
