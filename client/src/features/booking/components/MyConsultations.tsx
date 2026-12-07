import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { Button } from '@/components/ui/button';
import { formatDay, formatTime } from '@/lib/dates';
import { CONSULTATIONS_PER_PAGE, useConsultations } from '../api/team';
import { ConsultationStatusBadge } from './ConsultationStatusBadge';

/** A client's consultation history, newest first: everything booked with their email. */
export function MyConsultations() {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(1);
  const consultations = useConsultations({ from: '', status: '', page });

  return (
    <QueryState
      query={consultations}
      loadingLabel={t('consultations.loading')}
      errorMessage={t('consultations.loadFailed')}
      empty={{
        when: (data) => data.total === 0,
        title: t('consultations.emptyTitle'),
        description: t('portal.consultationsEmpty'),
        action: (
          <Button asChild variant="outline">
            <Link to="/book">{t('public.bookConsultation')}</Link>
          </Button>
        ),
      }}
    >
      {(data) => (
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col divide-y rounded-xl border bg-card">
            {data.items.map((consultation) => (
              <li
                key={consultation.id}
                className="flex flex-wrap items-center justify-between gap-2 p-4"
              >
                <div className="flex flex-col">
                  <span>
                    {formatDay(consultation.start, i18n.language)},{' '}
                    <bdi>{formatTime(consultation.start, i18n.language)}</bdi>
                  </span>
                  <span className="type-small text-muted-foreground" dir="auto">
                    {consultation.lawyerName}
                  </span>
                  <span className="type-small text-muted-foreground">
                    {t(consultation.mode === 'online' ? 'portal.online' : 'portal.inPerson')}
                  </span>
                </div>
                <ConsultationStatusBadge consultation={consultation} />
              </li>
            ))}
          </ul>
          <Pagination
            page={data.page}
            total={data.total}
            limit={CONSULTATIONS_PER_PAGE}
            onChange={setPage}
          />
        </div>
      )}
    </QueryState>
  );
}
