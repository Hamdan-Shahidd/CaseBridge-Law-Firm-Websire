import { useTranslation } from 'react-i18next';
import { QueryState } from '@/components/data/QueryState';
import { useCourtDay } from '@/features/portal/when';
import { formatDate, formatDateTime } from '@/lib/dates';
import { useWorkDashboard } from '../api/dashboard';
import { Entry, Section } from './Section';

/** Today's work for Lawyers and Staff. */
export function WorkDashboard() {
  const { t, i18n } = useTranslation();
  const courtDay = useCourtDay();
  const dashboard = useWorkDashboard();
  const caseLine = (item: { caseNumber: string; caseTitle: string }) =>
    `${item.caseNumber} ${item.caseTitle}`;

  return (
    <QueryState
      query={dashboard}
      loadingLabel={t('dashboard.loading')}
      errorMessage={t('dashboard.loadFailed')}
    >
      {(data) => (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Section
            title={t('dashboard.today')}
            {...data.todaysHearings}
            empty={t('dashboard.noToday')}
            all="/app/calendar?view=day"
          >
            {(hearing) => (
              <Entry
                key={hearing.id}
                to={`/app/cases/${hearing.caseId}?tab=hearings`}
                title={`${hearing.time ?? t('dashboard.timeNotFixed')} ${hearing.purpose}`}
                detail={[caseLine(hearing), hearing.court].filter(Boolean).join(', ')}
              />
            )}
          </Section>
          <Section
            title={t('dashboard.overdue')}
            {...data.overdueTasks}
            empty={t('dashboard.noOverdue')}
            all="/app/tasks?due=overdue&who=anyone"
          >
            {(task) => (
              <Entry
                key={task.id}
                to={`/app/cases/${task.caseId}?tab=tasks`}
                title={task.title}
                detail={`${t('tasks.dueOn', { date: courtDay(task.dueDate) })}, ${task.assigneeName}`}
              />
            )}
          </Section>
          <Section
            title={t('dashboard.review')}
            {...data.documentsToReview}
            empty={t('dashboard.noReview')}
          >
            {(item) => (
              <Entry
                key={item.itemId}
                to={`/app/cases/${item.caseId}?tab=checklist`}
                title={item.label}
                detail={`${caseLine(item)}. ${t('dashboard.waitingSince', { date: formatDate(item.submittedAt, i18n.language) })}`}
              />
            )}
          </Section>
          <Section
            title={t('dashboard.consultations')}
            {...data.consultations}
            empty={t('dashboard.noConsultations')}
            all="/app/consultations"
          >
            {(booking) => (
              <Entry
                key={booking.id}
                to="/app/consultations"
                title={booking.name}
                detail={`${formatDateTime(booking.start, i18n.language)}. ${t('dashboard.withLawyer', { name: booking.lawyerName })}`}
              />
            )}
          </Section>
          <Section
            title={t('dashboard.enquiries')}
            {...data.newEnquiries}
            empty={t('dashboard.noEnquiries')}
            all="/app/enquiries"
          >
            {(enquiry) => (
              <Entry
                key={enquiry.id}
                to="/app/enquiries"
                title={enquiry.name}
                detail={formatDate(enquiry.createdAt, i18n.language)}
              />
            )}
          </Section>
        </div>
      )}
    </QueryState>
  );
}
