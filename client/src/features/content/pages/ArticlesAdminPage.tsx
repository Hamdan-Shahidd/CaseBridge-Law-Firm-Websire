import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { PageHeader } from '@/components/content/PageHeader';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatDate } from '@/lib/dates';
import { usePageMeta } from '@/lib/seo';
import { CONTENT_PAGE_SIZE, useAdminArticles } from '../api/admin';

export function ArticlesAdminPage() {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(1);
  const articles = useAdminArticles(page);
  usePageMeta({
    title: t('content.articles.title'),
    description: t('content.articles.lead'),
    noIndex: true,
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('content.articles.title')} lead={t('content.articles.lead')}>
        <Button asChild>
          <Link to="/app/articles/new">{t('content.articles.add')}</Link>
        </Button>
      </PageHeader>
      <QueryState
        query={articles}
        loadingLabel={t('public.updates.loading')}
        errorMessage={t('public.updates.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('public.updates.emptyTitle'),
          description: t('content.articles.empty'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('content.articles.heading')}</TableHead>
                  <TableHead>{t('users.columns.status')}</TableHead>
                  <TableHead>{t('content.articles.author')}</TableHead>
                  <TableHead>{t('content.articles.changed')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((article) => (
                  <TableRow key={article.id}>
                    <TableCell className="min-w-48 whitespace-normal" dir="auto">
                      <Link
                        to={`/app/articles/${article.id}`}
                        className="text-primary underline underline-offset-4"
                      >
                        {article.title}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Badge variant={article.status === 'published' ? 'success' : 'outline'}>
                        {t(`content.status.${article.status}`)}
                      </Badge>
                    </TableCell>
                    <TableCell dir="auto">{article.authorName}</TableCell>
                    <TableCell>{formatDate(article.updatedAt, i18n.language)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pagination
              page={data.page}
              total={data.total}
              limit={CONTENT_PAGE_SIZE}
              onChange={setPage}
            />
          </div>
        )}
      </QueryState>
    </div>
  );
}
