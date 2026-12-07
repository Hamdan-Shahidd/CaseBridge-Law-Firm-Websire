import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '@/components/data/QueryState';
import { useFirm } from '@/features/settings/api/settings';
import { useReveal } from '@/lib/motion';
import { legalServiceData, useJsonLd, usePageMeta } from '@/lib/seo';
import { cn } from '@/lib/utils';
import { useArticles, useLawyers, usePracticeAreas } from '../api/content';
import { AreaList } from '../components/AreaList';
import { ArticleList } from '../components/ArticleList';
import { Hero } from '../components/home/Hero';
import { Journey } from '../components/home/Journey';
import { OfficeBand } from '../components/home/OfficeBand';
import { LawyerList } from '../components/LawyerList';
import { SectionHead } from '../components/SectionHead';

function Section({
  id,
  head,
  className,
  children,
}: {
  id: string;
  head: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const reveal = useReveal<HTMLDivElement>();
  return (
    <section aria-labelledby={id} className={className}>
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-24 sm:px-6 sm:py-32">
        <div {...reveal}>{head}</div>
        {children}
      </div>
    </section>
  );
}

export function HomePage() {
  const firm = useFirm();
  const { t } = useTranslation();
  const areas = usePracticeAreas();
  const lawyers = useLawyers({});
  const articles = useArticles(1, 3);

  usePageMeta({
    description: t('public.home.metaDescription', { firm: firm.name, city: firm.city }),
  });
  useJsonLd(legalServiceData(firm, areas.data?.items.map((area) => area.name.en) ?? []));

  return (
    <div className="flex flex-col">
      <Hero />

      <Section
        id="areas-title"
        head={
          <SectionHead
            id="areas-title"
            number="01"
            title={t('public.areas.title')}
            ur={t('public.home.areasUr')}
            link={{ to: '/practice-areas', text: t('public.home.allAreas') }}
          />
        }
      >
        <QueryState
          fillScreen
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

      <Journey />

      <Section
        id="lawyers-title"
        className="bg-secondary"
        head={
          <SectionHead
            id="lawyers-title"
            number="02"
            title={t('public.lawyersTitle')}
            ur={t('public.home.lawyersUr')}
            link={{ to: '/lawyers', text: t('public.home.allLawyers') }}
          />
        }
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
        id="updates-title"
        className={cn('bg-background')}
        head={
          <SectionHead
            id="updates-title"
            number="03"
            title={t('public.updates.title')}
            ur={t('public.home.updatesUr')}
            link={{ to: '/legal-updates', text: t('public.home.allUpdates') }}
          />
        }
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

      <OfficeBand />
    </div>
  );
}
