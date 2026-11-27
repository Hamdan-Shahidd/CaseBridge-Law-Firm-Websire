import type { PublicArticleSummary } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { ListHeading } from '../headings';
import { formatDate } from '@/lib/dates';

export function ArticleList({
  articles,
  heading: Heading = 'h3',
}: {
  articles: PublicArticleSummary[];
  heading?: ListHeading;
}) {
  const { i18n } = useTranslation();

  return (
    <ul className="flex flex-col divide-y rounded-xl border bg-card">
      {articles.map((article) => (
        <li key={article.slug} className="flex flex-col gap-1 p-4">
          <Heading className="type-subheading" dir="auto">
            <Link
              to={`/legal-updates/${article.slug}`}
              className="text-primary underline-offset-4 hover:underline"
            >
              {article.title}
            </Link>
          </Heading>
          <p className="type-small text-muted-foreground">
            <time dateTime={article.publishedAt}>
              {formatDate(article.publishedAt, i18n.language)}
            </time>
          </p>
          <p className="type-body max-w-prose text-muted-foreground" dir="auto">
            {article.excerpt}
          </p>
        </li>
      ))}
    </ul>
  );
}
