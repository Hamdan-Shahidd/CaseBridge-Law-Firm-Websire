import type { PortalCaseDetail, PortalHearing } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { CaseStatusBadge } from '@/features/cases/components/CaseStatusBadge';
import { useCourtDate } from '@/features/hearings/when';
import { formatDate } from '@/lib/dates';
import { CaseHistory } from '../components/CaseHistory';
import { LinkRow } from '../components/LinkRow';
import { NextHearingCard } from '../components/NextHearingCard';
import { PortalCaseLayout } from './PortalCaseLayout';

/** The rows leading to the checklist and the messages, saying what waits in each. */
function Actions({ detail }: { detail: PortalCaseDetail }) {
  const { t } = useTranslation();
  const { checklist, documents, unreadMessages } = detail;
  const base = `/portal/cases/${detail.case.id}`;
  const asked =
    checklist.needed > 0
      ? null
      : checklist.inReview > 0
        ? t('portal.inReview')
        : checklist.total > 0
          ? t('portal.allAccepted')
          : t('portal.nothingToSend');
  const shared = documents.length > 0 ? t('portal.sharedCount', { count: documents.length }) : null;

  return (
    <ul className="flex flex-col divide-y rounded-xl border bg-card">
      <LinkRow
        to={`${base}/documents`}
        title={t('portal.documents')}
        detail={[asked, shared].filter(Boolean).join('. ') || t('checklist.title')}
        badge={
          checklist.needed > 0 && (
            <Badge variant="warning">{t('portal.toSend', { count: checklist.needed })}</Badge>
          )
        }
      />
      <LinkRow
        to={`${base}/invoices`}
        title={t('portal.invoices')}
        detail={t('portal.invoicesDetail')}
      />
      <LinkRow
        to={`${base}/messages`}
        title={t('portal.messages')}
        detail={t('portal.writeToTeam')}
        badge={
          unreadMessages > 0 && (
            <Badge variant="info">{t('portal.newMessages', { count: unreadMessages })}</Badge>
          )
        }
      />
    </ul>
  );
}

function LaterHearings({ hearings }: { hearings: PortalHearing[] }) {
  const { t } = useTranslation();
  const courtDate = useCourtDate();
  if (hearings.length === 0) return null;

  return (
    <section aria-labelledby="later-title" className="flex flex-col gap-3">
      <h2 id="later-title" className="type-heading">
        {t('portal.laterHearings')}
      </h2>
      <ul className="flex flex-col divide-y rounded-xl border bg-card">
        {hearings.map((hearing) => (
          <li key={hearing.id} className="flex flex-col p-4">
            <span className="type-body font-semibold">{courtDate(hearing.date, hearing.time)}</span>
            <span className="type-small text-muted-foreground" dir="auto">
              {hearing.purpose}
            </span>
            {hearing.court && (
              <span className="type-small text-muted-foreground" dir="auto">
                {hearing.court}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Details({ record }: { record: PortalCaseDetail['case'] }) {
  const { t, i18n } = useTranslation();
  const rows = [
    ['courtCaseNumber', record.courtCaseNumber],
    ['court', record.court],
    ['lawyers', record.lawyers.filter(Boolean).join(', ')],
    ['opened', formatDate(record.openedAt, i18n.language)],
  ] as const;

  return (
    <section aria-labelledby="details-title" className="flex flex-col gap-3">
      <h2 id="details-title" className="type-heading">
        {t('portal.details')}
      </h2>
      <dl className="flex flex-col gap-3">
        {rows.map(
          ([name, value]) =>
            value && (
              <div key={name} className="flex flex-col">
                <dt className="type-small text-muted-foreground">{t(`portal.fields.${name}`)}</dt>
                <dd className="type-body wrap-anywhere">
                  <bdi>{value}</bdi>
                </dd>
              </div>
            ),
        )}
      </dl>
    </section>
  );
}

export function PortalCasePage() {
  return (
    <PortalCaseLayout back="cases">
      {(detail) => (
        <div className="flex flex-col gap-8">
          <header className="flex flex-col items-start gap-2">
            <h1 className="type-title wrap-anywhere" dir="auto">
              {detail.case.title}
            </h1>
            {/* The number the office will ask for on the phone. */}
            <div className="flex flex-wrap items-center gap-2">
              <bdi className="type-figures text-muted-foreground">{detail.case.caseNumber}</bdi>
              <CaseStatusBadge status={detail.case.status} />
            </div>
          </header>
          <div className="flex flex-col gap-4">
            <NextHearingCard hearing={detail.hearings[0]} />
            <Actions detail={detail} />
          </div>
          <LaterHearings hearings={detail.hearings.slice(1)} />
          <CaseHistory events={detail.events} />
          <Details record={detail.case} />
        </div>
      )}
    </PortalCaseLayout>
  );
}
