import { useTranslation } from 'react-i18next';
import { QueryState } from '@/components/data/QueryState';
import { useFirm } from '@/features/settings/api/settings';
import { usePageMeta } from '@/lib/seo';
import { usePracticeAreas } from '../api/content';
import { AreaList } from '../components/AreaList';
import { PublicHeader } from '../components/PublicHeader';

export function PracticeAreasPage() {
  const firm = useFirm();
  const { t } = useTranslation();
  const areas = usePracticeAreas();
  usePageMeta({
    title: t('public.areas.title'),
    description: t('public.areas.metaDescription', { firm: firm.name, city: firm.city }),
  });

  return (
    <div className="flex flex-col gap-8">
      <PublicHeader title={t('public.areas.title')} lead={t('public.areas.lead')} />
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
