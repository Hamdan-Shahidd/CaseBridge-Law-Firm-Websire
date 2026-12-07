import type { Hearing } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '@/lib/dates';
import { useCourtDate } from '../when';

/** Where and why, what came of it, and every move with its reason. For the firm only. */
export function HearingFacts({ hearing }: { hearing: Hearing }) {
  const { t, i18n } = useTranslation();
  const courtDate = useCourtDate();

  return (
    <div className="flex flex-col gap-2 type-body">
      <p className="wrap-anywhere" dir="auto">
        {hearing.purpose}
      </p>
      <p className="type-small text-muted-foreground wrap-anywhere" dir="auto">
        {hearing.court ?? t('hearings.noCourt')}
      </p>
      {hearing.outcome && (
        <p className="wrap-anywhere" dir="auto">
          {t('hearings.outcomeWas', { outcome: hearing.outcome })}
        </p>
      )}
      {hearing.cancelReason && (
        <p className="wrap-anywhere" dir="auto">
          {t('hearings.cancelledBecause', { reason: hearing.cancelReason })}
        </p>
      )}
      {hearing.history.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="type-small font-medium">{t('hearings.history')}</p>
          {/* Signal Rust marks a moved date, as the brand reserves it for. */}
          <ol className="flex flex-col gap-3 border-s-2 border-signal ps-3 type-small">
            {hearing.history.map((change) => (
              <li key={change.changedAt} className="flex flex-col gap-0.5">
                <span className="font-medium text-signal">
                  {t('hearings.movedFromTo', {
                    from: courtDate(change.oldDate, change.oldTime),
                    to: courtDate(change.newDate, change.newTime),
                  })}
                </span>
                <span className="wrap-anywhere" dir="auto">
                  {t('hearings.reasonWas', { reason: change.reason })}
                </span>
                <span className="text-muted-foreground">
                  <bdi>{change.changedByName}</bdi> ·{' '}
                  {formatDateTime(change.changedAt, i18n.language)}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
