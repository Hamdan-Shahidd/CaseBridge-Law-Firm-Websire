import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { useFirm } from '@/features/settings/api/settings';
import { useLocalizedName } from '@/lib/localize';
import { usePageMeta } from '@/lib/seo';
import { LAWYERS_PER_PAGE, useLawyerCities, useLawyers, usePracticeAreas } from '../api/content';
import { LawyerList } from '../components/LawyerList';
import { PublicHeader } from '../components/PublicHeader';

/** The directory. Filters live in the address, so a filtered list can be shared. */
export function LawyersPage() {
  const firm = useFirm();
  const { t } = useTranslation();
  const localize = useLocalizedName();
  const [params, setParams] = useSearchParams();
  const area = params.get('area') ?? '';
  const city = params.get('city') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const areaId = useId();
  const cityId = useId();

  const lawyers = useLawyers({ area, city, page });
  const areas = usePracticeAreas();
  const cities = useLawyerCities();

  usePageMeta({
    title: t('public.lawyersTitle'),
    description: t('lawyers.metaDescription', { firm: firm.name, city: firm.city }),
  });

  const setFilter = (key: 'area' | 'city', value: string) => {
    const next = new URLSearchParams(params);
    next.delete('page');
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const setPage = (value: number) => {
    const next = new URLSearchParams(params);
    next.set('page', String(value));
    setParams(next);
  };

  return (
    <div className="flex flex-col gap-8">
      <PublicHeader title={t('public.lawyersTitle')} lead={t('lawyers.lead')} />

      <form
        role="search"
        aria-label={t('lawyers.filterLabel')}
        onSubmit={(event) => event.preventDefault()}
        className="flex flex-col gap-4 sm:flex-row sm:items-end"
      >
        <Field className="sm:w-64">
          <FieldLabel htmlFor={areaId}>{t('lawyers.areaFilter')}</FieldLabel>
          <NativeSelect
            id={areaId}
            className="w-full"
            value={area}
            onChange={(event) => setFilter('area', event.target.value)}
          >
            <NativeSelectOption value="">{t('lawyers.anyArea')}</NativeSelectOption>
            {areas.data?.items.map((item) => (
              <NativeSelectOption key={item.slug} value={item.slug}>
                {localize(item.name)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field className="sm:w-64">
          <FieldLabel htmlFor={cityId}>{t('lawyers.cityFilter')}</FieldLabel>
          <NativeSelect
            id={cityId}
            className="w-full"
            value={city}
            onChange={(event) => setFilter('city', event.target.value)}
          >
            <NativeSelectOption value="">{t('lawyers.anyCity')}</NativeSelectOption>
            {cities.data?.map((item) => (
              <NativeSelectOption key={item} value={item}>
                {item}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        {(area || city) && (
          <Button type="button" variant="ghost" onClick={() => setParams({}, { replace: true })}>
            {t('lawyers.clear')}
          </Button>
        )}
      </form>

      <QueryState
        query={lawyers}
        loadingLabel={t('lawyers.loading')}
        errorMessage={t('lawyers.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('lawyers.emptyTitle'),
          description: area || city ? t('lawyers.noMatch') : t('lawyers.empty'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <p role="status" className="type-small text-muted-foreground">
              {t('lawyers.count', { count: data.total })}
            </p>
            <LawyerList lawyers={data.items} heading="h2" />
            <Pagination
              page={data.page}
              total={data.total}
              limit={LAWYERS_PER_PAGE}
              onChange={setPage}
            />
          </div>
        )}
      </QueryState>
    </div>
  );
}
