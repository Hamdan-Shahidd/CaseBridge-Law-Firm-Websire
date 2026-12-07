import type { PortalCaseSummary } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Pagination } from '@/components/data/Pagination';
import { Badge } from '@/components/ui/badge';
import { CaseStatusBadge } from '@/features/cases/components/CaseStatusBadge';
import { useCourtDate } from '@/features/hearings/when';
import { PORTAL_CASES_PER_PAGE, type usePortalCases } from '../api/portal';

function CaseCard({ record }: { record: PortalCaseSummary }) {
  const { t } = useTranslation();
  const courtDate = useCourtDate();
  const { checklist, nextHearing, unreadMessages } = record;

  return (
    <li>
      {/* The whole card is the link, so a thumb cannot miss it. */}
      <Link
        to={`/portal/cases/${record.id}`}
        className="flex flex-col gap-2 rounded-xl border bg-card p-4 outline-none focus-visible:ring-3 focus-visible:ring-ring"
      >
        <span className="type-subheading text-primary wrap-anywhere" dir="auto">
          {record.title}
        </span>
        <span className="flex flex-wrap items-center gap-2">
          <bdi className="type-small type-figures text-muted-foreground">{record.caseNumber}</bdi>
          <CaseStatusBadge status={record.status} />
        </span>
        <span className="type-body">
          {nextHearing
            ? t('portal.nextOn', { when: courtDate(nextHearing.date, nextHearing.time) })
            : t('portal.noHearingYet')}
        </span>
        {(checklist.needed > 0 || unreadMessages > 0) && (
          <span className="flex flex-wrap gap-2">
            {checklist.needed > 0 && (
              <Badge variant="warning">{t('portal.toSend', { count: checklist.needed })}</Badge>
            )}
            {unreadMessages > 0 && (
              <Badge variant="info">{t('portal.newMessages', { count: unreadMessages })}</Badge>
            )}
          </span>
        )}
      </Link>
    </li>
  );
}

type Cases = NonNullable<ReturnType<typeof usePortalCases>['data']>;

export function MyCases({ cases, onPage }: { cases: Cases; onPage: (page: number) => void }) {
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-3">
        {cases.items.map((record) => (
          <CaseCard key={record.id} record={record} />
        ))}
      </ul>
      <Pagination
        page={cases.page}
        total={cases.total}
        limit={PORTAL_CASES_PER_PAGE}
        onChange={onPage}
      />
    </div>
  );
}
