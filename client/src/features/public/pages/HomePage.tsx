import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { QueryState } from '@/components/data/QueryState';
import { Button } from '@/components/ui/button';
import { FIRM } from '@/config/firm';
import { legalServiceData, useJsonLd, usePageMeta } from '@/lib/seo';
import { useArticles, useLawyers, usePracticeAreas } from '../api/content';
import { AreaList } from '../components/AreaList';
import { ArticleList } from '../components/ArticleList';
import { LawyerList } from '../components/LawyerList';

function Section({
  id,
  title,
  linkTo,
  linkText,
  children,
}: {
  id: string;
  title: string;
  linkTo: string;
  linkText: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`${id}-title`} className="type-heading">
          {title}
        </h2>
        <Link to={linkTo} className="py-1 type-small text-primary underline underline-offset-4">
          {linkText}
        </Link>
      </div>
      {children}
    </section>
  );
}

export function HomePage() {
  const { t } = useTranslation();
  const areas = usePracticeAreas();
  const lawyers = useLawyers({});
  const articles = useArticles(1, 3);

  usePageMeta({
    description: t('public.home.metaDescription', { firm: FIRM.name, city: FIRM.city }),
  });
  useJsonLd(legalServiceData(areas.data?.items.map((area) => area.name.en) ?? []));

  return (
    <div className="flex flex-col gap-12">
      <header className="flex max-w-prose flex-col items-start gap-4">
        <h1 className="type-display">{t('public.home.title', { city: FIRM.city })}</h1>
        <p className="type-lead text-muted-foreground">
          {t('public.home.lead', { firm: FIRM.name })}
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link to="/contact">{t('public.bookConsultation')}</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link to="/lawyers">{t('public.home.browseLawyers')}</Link>
          </Button>
        </div>
      </header>

      <Section
        id="areas"
        title={t('public.areas.title')}
        linkTo="/practice-areas"
        linkText={t('public.home.allAreas')}
      >
        <QueryState
          query={areas}
          loadingLabel={t('public.areas.loading')}
          errorMessage={t('public.areas.loadFailed')}
          empty={{
            when: (page) => page.items.length === 0,
            title: t('public.areas.emptyTitle'),
            description: t('public.areas.empty'),
          }}
        >
          {(page) => <AreaList areas={page.items} />}
        </QueryState>
      </Section>

      <Section
        id="lawyers"
        title={t('public.lawyersTitle')}
        linkTo="/lawyers"
        linkText={t('public.home.allLawyers')}
      >
        <QueryState
          query={lawyers}
          loadingLabel={t('lawyers.loading')}
          errorMessage={t('lawyers.loadFailed')}
          empty={{
            when: (page) => page.items.length === 0,
            title: t('lawyers.emptyTitle'),
            description: t('lawyers.empty'),
          }}
        >
          {(page) => <LawyerList lawyers={page.items.slice(0, 4)} />}
        </QueryState>
      </Section>

      <Section
        id="updates"
        title={t('public.updates.title')}
        linkTo="/legal-updates"
        linkText={t('public.home.allUpdates')}
      >
        <QueryState
          query={articles}
          loadingLabel={t('public.updates.loading')}
          errorMessage={t('public.updates.loadFailed')}
          empty={{
            when: (page) => page.items.length === 0,
            title: t('public.updates.emptyTitle'),
            description: t('public.updates.empty'),
          }}
        >
          {(page) => <ArticleList articles={page.items} />}
        </QueryState>
      </Section>
    </div>
  );
}
