import type { PublicLawyerSummary } from '@casebridge/shared';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { LAWYERS_PER_PAGE, useLawyers, usePracticeAreas } from '@/features/public/api/content';
import { useLocalizedName } from '@/lib/localize';

/** Step 1: choose a practice area to narrow the list, then a lawyer. */
export function LawyerStep({
  area,
  onAreaChange,
  onChoose,
}: {
  area: string;
  onAreaChange: (area: string) => void;
  onChoose: (lawyer: PublicLawyerSummary) => void;
}) {
  const { t } = useTranslation();
  const localize = useLocalizedName();
  const areaId = useId();
  const [page, setPage] = useState(1);
  const areas = usePracticeAreas();
  const lawyers = useLawyers({ area, page });

  return (
    <div className="flex flex-col gap-4">
      <Field className="sm:w-72">
        <FieldLabel htmlFor={areaId}>{t('lawyers.areaFilter')}</FieldLabel>
        <NativeSelect
          id={areaId}
          className="w-full"
          value={area}
          onChange={(event) => {
            setPage(1);
            onAreaChange(event.target.value);
          }}
        >
          <NativeSelectOption value="">{t('lawyers.anyArea')}</NativeSelectOption>
          {areas.data?.items.map((item) => (
            <NativeSelectOption key={item.slug} value={item.slug}>
              {localize(item.name)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>

      <QueryState
        query={lawyers}
        loadingLabel={t('lawyers.loading')}
        errorMessage={t('lawyers.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('lawyers.emptyTitle'),
          description: area ? t('lawyers.noMatch') : t('lawyers.empty'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <ul className="flex flex-col divide-y rounded-xl border bg-card">
              {data.items.map((lawyer) => (
                <li
                  key={lawyer.slug}
                  className="flex flex-wrap items-center justify-between gap-3 p-4"
                >
                  <div className="flex flex-col gap-1">
                    <h3 className="type-subheading" dir="auto">
                      {lawyer.name}
                    </h3>
                    <p className="type-small text-muted-foreground">
                      {[lawyer.city, ...lawyer.practiceAreas.map((a) => localize(a.name))].join(
                        ' · ',
                      )}
                    </p>
                  </div>
                  <Button
                    size="lg"
                    variant="outline"
                    onClick={() => onChoose(lawyer)}
                    aria-label={t('booking.chooseLawyer', { name: lawyer.name })}
                  >
                    {t('booking.choose')}
                  </Button>
                </li>
              ))}
            </ul>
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
