import { can, type CaseDetail, type DocumentRequest } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { useAuth } from '@/features/auth/auth-context';
import { useCourtDay } from '@/features/portal/when';
import { formatDate } from '@/lib/dates';
import { REQUESTS_PER_PAGE, useDocumentRequests } from '../api/checklist';
import { RequestDialog } from './RequestDialog';
import { TeamItem } from './TeamItem';

function Request({ request, editable }: { request: DocumentRequest; editable: boolean }) {
  const { t, i18n } = useTranslation();
  const courtDay = useCourtDay();
  const heading = t('checklist.askedOf', {
    name: request.clientName,
    date: formatDate(request.createdAt, i18n.language),
  });

  return (
    <section aria-label={heading} className="flex flex-col gap-2">
      <h2 className="type-body">{heading}</h2>
      {request.dueDate && (
        <p className="type-small text-muted-foreground">
          {t('checklist.dueDate')}: {courtDay(request.dueDate)}
        </p>
      )}
      <ul className="flex flex-col divide-y rounded-xl border bg-card">
        {request.items.map((item) => (
          <TeamItem
            key={item.id}
            caseId={request.caseId}
            requestId={request.id}
            item={item}
            editable={editable}
          />
        ))}
      </ul>
    </section>
  );
}

export function ChecklistTab({ record }: { record: CaseDetail }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const [page, setPage] = useState(1);
  const requests = useDocumentRequests(record.id, page);
  const editable =
    record.isActive &&
    auth.status === 'authenticated' &&
    can(auth.user.role, 'documentRequests.manage');

  return (
    <div className="flex max-w-prose flex-col gap-6">
      <p className="text-muted-foreground">{t('checklist.teamLead')}</p>
      {editable && record.status !== 'closed' && <RequestDialog record={record} />}
      <QueryState
        query={requests}
        loadingLabel={t('checklist.loading')}
        errorMessage={t('checklist.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('checklist.teamEmptyTitle'),
          description: t('checklist.teamEmptyBody'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-6">
            {data.items.map((request) => (
              <Request key={request.id} request={request} editable={editable} />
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
    </div>
  );
}
