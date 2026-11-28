import { ENQUIRY_TYPES, type PublicPracticeArea } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { NotFoundPage } from '@/app/NotFoundPage';
import { Prose } from '@/components/content/Prose';
import { QueryState } from '@/components/data/QueryState';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { useLocalizedName } from '@/lib/localize';
import { usePageMeta } from '@/lib/seo';
import { useLawyers, usePracticeArea } from '../api/content';
import { LawyerList } from '../components/LawyerList';
import { PageHeader } from '@/components/content/PageHeader';
import { summarize } from '../text';

function AreaContent({ area }: { area: PublicPracticeArea }) {
  const { t } = useTranslation();
  const name = useLocalizedName()(area.name);
  const lawyers = useLawyers({ area: area.slug });
  usePageMeta({ title: name, description: summarize(area.description) });
  const type = (ENQUIRY_TYPES as readonly string[]).includes(area.slug) ? area.slug : '';

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col items-start gap-6">
        <PageHeader title={name} />
        <Prose text={area.description} />
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link to={`/book?area=${area.slug}`}>{t('public.bookConsultation')}</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link to={type ? `/contact?type=${type}` : '/contact'}>
              {t('public.contactOffice')}
            </Link>
          </Button>
        </div>
      </div>
      <section aria-labelledby="area-lawyers" className="flex flex-col gap-4">
        <h2 id="area-lawyers" className="type-heading">
          {t('public.areas.lawyersTitle')}
        </h2>
        <QueryState
          query={lawyers}
          loadingLabel={t('lawyers.loading')}
          errorMessage={t('lawyers.loadFailed')}
          empty={{
            when: (page) => page.items.length === 0,
            title: t('lawyers.emptyTitle'),
            description: t('public.areas.noLawyers'),
          }}
        >
          {(page) => <LawyerList lawyers={page.items} />}
        </QueryState>
      </section>
    </div>
  );
}

export function PracticeAreaPage() {
  const { t } = useTranslation();
  const { slug = '' } = useParams();
  const area = usePracticeArea(slug);

  if (area.error instanceof ApiError && area.error.status === 404) return <NotFoundPage />;

  return (
    <QueryState
      query={area}
      loadingLabel={t('public.areas.loading')}
      errorMessage={t('public.areas.loadFailed')}
    >
      {(data) => <AreaContent area={data} />}
    </QueryState>
  );
}
