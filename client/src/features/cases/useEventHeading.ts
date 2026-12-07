import { CASE_STATUSES, type CaseEvent } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { useCourtDate } from '@/features/hearings/when';

type Worded = Pick<CaseEvent, 'type' | 'title' | 'hearing'>;

/**
 * The words for a timeline entry, the same for the firm and the client: what was typed, or for
 * system entries a sentence from their type.
 */
export function useEventHeading({ forClient = false } = {}) {
  const { t } = useTranslation();
  const courtDate = useCourtDate();
  return (event: Worded) => {
    const about = event.hearing;
    if (about) {
      const when = courtDate(about.date, about.time);
      switch (event.type) {
        case 'hearing_scheduled':
          return t('cases.timeline.hearing.scheduled', { when });
        case 'hearing_rescheduled':
          return t('cases.timeline.hearing.moved', {
            from: courtDate(about.previousDate ?? about.date, about.previousTime),
            to: when,
          });
        case 'hearing_updated':
          return t('cases.timeline.hearing.updated', {
            when,
            court: about.court ?? t('hearings.noCourt'),
          });
        case 'hearing_held':
          return t('cases.timeline.hearing.held', { when, outcome: event.title });
        case 'hearing_cancelled':
          return t('cases.timeline.hearing.cancelled', { when });
      }
    }
    if (event.type === 'status_changed') {
      const status = CASE_STATUSES.find((known) => known === event.title);
      return t('cases.timeline.statusChanged', {
        status: status ? t(`cases.status.${status}`) : event.title,
      });
    }
    if (event.type === 'document_shared') {
      const key = forClient ? 'portal.documentShared' : 'cases.timeline.documentShared';
      return t(key, { name: event.title });
    }
    return event.title || t(`cases.timeline.types.${event.type}`);
  };
}
