import type { PortalDocumentRequest } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { useCourtDay } from '@/features/portal/when';
import { todayInPakistan } from '@/lib/dates';
import { REQUESTS_PER_PAGE, usePortalChecklist } from '../api/checklist';
import { PortalItem } from './PortalItem';

function Request({ caseId, request }: { caseId: string; request: PortalDocumentRequest }) {
  const { t } = useTranslation();
  const courtDay = useCourtDay();
  const total = request.items.length;
  const sent = request.items.filter(
    (item) => item.status === 'submitted' || item.status === 'accepted',
  ).length;
  const accepted = request.items.every((item) => item.status === 'accepted');
  const late = request.dueDate !== null && request.dueDate < todayInPakistan() && sent < total;
  const progress = accepted ? t('checklist.accepted') : t('checklist.progress', { sent, total });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 className="type-body font-semibold">{progress}</h2>
          {request.dueDate && sent < total && (
            <p
              className={
                late ? 'type-small font-medium text-signal' : 'type-small text-muted-foreground'
              }
            >
              {t(late ? 'checklist.overdue' : 'checklist.due', {
                date: courtDay(request.dueDate),
              })}
            </p>
          )}
        </div>
        {/* The words above say the same, so the bar is for the eye only. */}
        <div aria-hidden="true" className="flex gap-1">
          {request.items.map((item) => (
            <span
              key={item.id}
              className={`h-2 flex-1 rounded-full ${
                item.status === 'accepted'
                  ? 'bg-success'
                  : item.status === 'submitted'
                    ? 'bg-primary'
                    : 'bg-secondary'
              }`}
            />
          ))}
        </div>
      </div>
      {sent === total && !accepted && (
        <p className="type-small text-muted-foreground">{t('checklist.nothingMore')}</p>
      )}
      <ul className="flex flex-col divide-y rounded-xl border bg-card">
        {request.items.map((item) => (
          <PortalItem key={item.id} caseId={caseId} requestId={request.id} item={item} />
        ))}
      </ul>
    </div>
  );
}

export function PortalChecklist({ caseId }: { caseId: string }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const checklist = usePortalChecklist(caseId, page);

  return (
    <QueryState
      query={checklist}
      loadingLabel={t('checklist.loading')}
      errorMessage={t('checklist.loadFailed')}
      empty={{
        when: (data) => data.total === 0,
        title: t('checklist.emptyTitle'),
        description: t('checklist.emptyBody'),
      }}
    >
      {(data) => (
        <div className="flex flex-col gap-8">
          <p className="type-small text-muted-foreground">{t('checklist.fileHint')}</p>
          {data.items.map((request) => (
            <Request key={request.id} caseId={caseId} request={request} />
          ))}
          <Pagination
            page={data.page}
            total={data.total}
            limit={REQUESTS_PER_PAGE}
            onChange={setPage}
          />
        </div>
      )}
    </QueryState>
  );
}
