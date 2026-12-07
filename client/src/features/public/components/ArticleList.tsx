import type { PublicArticleSummary } from '@casebridge/shared';
import { ArrowRightIcon } from 'lucide-react';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { formatDate } from '@/lib/dates';
import { useReveal } from '@/lib/motion';
import type { ListHeading } from '../headings';

/** Legal updates as dated entries in a register: the date, the title in Fraunces, the excerpt. */
export function ArticleList({
  articles,
  heading: Heading = 'h3',
}: {
  articles: PublicArticleSummary[];
  heading?: ListHeading;
}) {
  const { i18n } = useTranslation();
  const reveal = useReveal<HTMLUListElement>();

  return (
    <ul {...reveal} className="flex flex-col">
      {articles.map((article, index) => (
        <li
          key={article.slug}
          data-stagger
          style={{ '--i': index } as CSSProperties}
          // The title is the link, and its ::after covers the row, so the whole entry is
          // clickable while a screen reader hears only the title.
          className="group relative grid gap-x-8 gap-y-2 border-b border-foreground/15 py-7 first:border-t has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring sm:grid-cols-[10rem_1fr_auto] sm:py-9"
        >
          <time dateTime={article.publishedAt} className="type-label pt-1.5 text-muted-foreground">
            {formatDate(article.publishedAt, i18n.language)}
          </time>
          <div className="flex flex-col gap-2">
            <Heading className="type-subheading text-[1.35rem] sm:text-[1.6rem]" dir="auto">
              <Link
                to={`/legal-updates/${article.slug}`}
                className="link-sweep outline-none after:absolute after:inset-0"
              >
                {article.title}
              </Link>
            </Heading>
            <p className="type-body max-w-prose text-muted-foreground" dir="auto">
              {article.excerpt}
            </p>
          </div>
          <ArrowRightIcon
            aria-hidden="true"
            className="hidden size-6 transition-transform duration-500 ease-[var(--ease-bridge)] group-hover:translate-x-2 sm:block rtl:-scale-x-100 rtl:group-hover:-translate-x-2"
          />
        </li>
      ))}
    </ul>
  );
}
