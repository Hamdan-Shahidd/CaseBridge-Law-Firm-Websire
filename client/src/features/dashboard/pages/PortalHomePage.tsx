import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '@/components/data/QueryState';
import { useAuth } from '@/features/auth/auth-context';
import { MyConsultations } from '@/features/booking/components/MyConsultations';
import { ClientSummary } from '@/features/dashboard/components/ClientSummary';
import { usePortalCases } from '@/features/portal/api/portal';
import { MyCases } from '@/features/portal/components/MyCases';
import { usePageMeta } from '@/lib/seo';

/** Client home: what is next and what is waiting, their cases, then their consultations. */
export function PortalHomePage() {
  const { t } = useTranslation();
  const auth = useAuth();
  const name = auth.status === 'authenticated' ? auth.user.name : '';
  const [page, setPage] = useState(1);
  const cases = usePortalCases(page);
  usePageMeta({ title: t('portal.title'), description: t('portal.title'), noIndex: true });

  return (
    <div className="mx-auto flex w-full max-w-prose flex-col gap-8">
      <div>
        <h1 className="type-title">{t('portal.title')}</h1>
        <p className="text-muted-foreground" dir="auto">
          {t('portal.welcome', { name })}
        </p>
      </div>
      <QueryState
        query={cases}
        loadingLabel={t('portal.loading')}
        errorMessage={t('portal.loadFailed')}
      >
        {(data) =>
          // Someone who has only booked a consultation sees their consultations alone.
          data.total === 0 ? null : (
            <div className="flex flex-col gap-8">
              <ClientSummary />
              <section aria-labelledby="cases-title" className="flex flex-col gap-4">
                <h2 id="cases-title" className="type-heading">
                  {t('portal.casesTitle')}
                </h2>
                <MyCases cases={data} onPage={setPage} />
              </section>
            </div>
          )
        }
      </QueryState>
      <section aria-labelledby="consultations-title" className="flex flex-col gap-4">
        <h2 id="consultations-title" className="type-heading">
          {t('portal.consultationsTitle')}
        </h2>
        <MyConsultations />
      </section>
    </div>
  );
}
