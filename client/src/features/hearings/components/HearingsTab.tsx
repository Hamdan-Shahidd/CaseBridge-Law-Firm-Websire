import { can, type CaseDetail, type Hearing } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { useAuth } from '@/features/auth/auth-context';
import { HEARINGS_PER_PAGE, useCaseHearings } from '../api/hearings';
import { useCourtDate } from '../when';
import { AddHearingDialog } from './AddHearingDialog';
import { HearingActions, type HearingMode } from './HearingActions';
import { HearingDialog } from './HearingDialog';
import { HearingFacts } from './HearingFacts';
import { HearingStatusBadge } from './HearingStatusBadge';

export function HearingsTab({ record }: { record: CaseDetail }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const courtDate = useCourtDate();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<{ id: string; mode: HearingMode } | null>(null);
  const hearings = useCaseHearings(record.id, page);
  const editable =
    record.isActive && auth.status === 'authenticated' && can(auth.user.role, 'hearings.write');
  const chosen = hearings.data?.items.find((hearing: Hearing) => hearing.id === open?.id);

  return (
    <div className="flex max-w-prose flex-col gap-5">
      {editable &&
        (record.status === 'closed' ? (
          <p className="text-muted-foreground">{t('hearings.caseClosed')}</p>
        ) : (
          <AddHearingDialog record={record} />
        ))}
      <QueryState
        query={hearings}
        loadingLabel={t('hearings.loading')}
        errorMessage={t('hearings.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('hearings.emptyTitle'),
          description: t('hearings.emptyBody'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <ul className="flex flex-col gap-3">
              {data.items.map((hearing) => (
                <li key={hearing.id} className="flex flex-col gap-3 rounded-lg border bg-card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 className="type-subheading">{courtDate(hearing.date, hearing.time)}</h2>
                    <HearingStatusBadge status={hearing.status} />
                  </div>
                  <HearingFacts hearing={hearing} />
                  {editable && hearing.status === 'scheduled' && (
                    <HearingActions
                      hearing={hearing}
                      choose={(mode) => setOpen({ id: hearing.id, mode })}
                    />
                  )}
                </li>
              ))}
            </ul>
            <Pagination
              page={data.page}
              total={data.total}
              limit={HEARINGS_PER_PAGE}
              onChange={setPage}
            />
          </div>
        )}
      </QueryState>
      {open && chosen && (
        <HearingDialog
          hearing={chosen}
          mode={open.mode}
          editable={editable}
          setMode={(mode) => setOpen({ id: chosen.id, mode })}
          close={() => setOpen(null)}
        />
      )}
    </div>
  );
}
