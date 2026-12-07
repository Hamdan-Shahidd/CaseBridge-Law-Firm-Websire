import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

/** One box of a dashboard: how many, the first few, and where the rest are. */
export function Section<T>({
  title,
  total,
  items,
  empty,
  all,
  children,
}: {
  title: string;
  total: number;
  items: T[];
  empty: string;
  all?: string;
  children: (item: T) => ReactNode;
}) {
  const { t } = useTranslation();
  const id = useId();

  return (
    <section aria-labelledby={id} className="flex flex-col rounded-xl border bg-card">
      <div className="flex items-baseline justify-between gap-3 border-b px-4 py-3">
        <h2 id={id} className="type-subheading">
          {title}
        </h2>
        <span className="type-heading type-figures">{total}</span>
      </div>
      {items.length === 0 ? (
        <p className="p-4 text-muted-foreground">{empty}</p>
      ) : (
        <ul className="flex flex-col divide-y">{items.map(children)}</ul>
      )}
      {all && (
        <Link
          to={all}
          aria-label={`${t('dashboard.seeAll')}: ${title}`}
          className="mt-auto border-t px-4 py-3 type-small text-primary underline underline-offset-4"
        >
          {t('dashboard.seeAll')}
        </Link>
      )}
    </section>
  );
}

/** One entry of a box, as a link to where it can be dealt with. */
export function Entry({ to, title, detail }: { to: string; title: ReactNode; detail: ReactNode }) {
  return (
    <li>
      <Link to={to} className="flex min-h-14 flex-col justify-center px-4 py-2 hover:bg-muted">
        <span className="type-body wrap-anywhere" dir="auto">
          {title}
        </span>
        <span className="type-small text-muted-foreground wrap-anywhere">{detail}</span>
      </Link>
    </li>
  );
}
