import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { QueryState } from '@/components/data/QueryState';
import { NextHearingCard } from '@/features/portal/components/NextHearingCard';
import { useClientDashboard } from '../api/dashboard';
import { Entry, Section } from './Section';

/** What a client should know first: the next hearing, and what is waiting for them. */
export function ClientSummary() {
  const { t } = useTranslation();
  const dashboard = useClientDashboard();

  return (
    <QueryState
      query={dashboard}
      loadingLabel={t('dashboard.loading')}
      errorMessage={t('dashboard.loadFailed')}
    >
      {({ nextHearing, outstandingDocuments, unreadMessages }) => (
        <div className="flex flex-col gap-4">
          <NextHearingCard hearing={nextHearing ?? undefined} />
          {nextHearing && (
            <Link
              to={`/portal/cases/${nextHearing.caseId}`}
              className="self-start py-1 text-primary underline underline-offset-4"
              dir="auto"
            >
              {nextHearing.caseTitle}
            </Link>
          )}
          <Section
            title={t('dashboard.documentsToSend')}
            {...outstandingDocuments}
            empty={t('dashboard.nothingWaiting')}
          >
            {(item) => (
              <Entry
                key={item.caseId}
                to={`/portal/cases/${item.caseId}/documents`}
                title={item.caseTitle}
                detail={t('portal.toSend', { count: item.needed })}
              />
            )}
          </Section>
          <Section
            title={t('dashboard.unreadMessages')}
            {...unreadMessages}
            empty={t('dashboard.nothingWaiting')}
          >
            {(item) => (
              <Entry
                key={item.caseId}
                to={`/portal/cases/${item.caseId}/messages`}
                title={item.caseTitle}
                detail={t('portal.newMessages', { count: item.unread })}
              />
            )}
          </Section>
        </div>
      )}
    </QueryState>
  );
}
