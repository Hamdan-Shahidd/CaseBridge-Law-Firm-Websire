import { useTranslation } from 'react-i18next';
import { QueryState } from '@/components/data/QueryState';
import { FIRM } from '@/config/firm';
import { usePageMeta } from '@/lib/seo';
import { usePracticeAreas } from '../api/content';
import { AreaList } from '../components/AreaList';
import { PageHeader } from '@/components/content/PageHeader';

export function PracticeAreasPage() {
  const { t } = useTranslation();
  const areas = usePracticeAreas();
  usePageMeta({
    title: t('public.areas.title'),
    description: t('public.areas.metaDescription', { firm: FIRM.name, city: FIRM.city }),
  });

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t('public.areas.title')} lead={t('public.areas.lead')} />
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
        {(page) => <AreaList areas={page.items} heading="h2" />}
      </QueryState>
    </div>
  );
}
