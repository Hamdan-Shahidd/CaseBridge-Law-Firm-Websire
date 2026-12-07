import type { PortalHearing } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { dateParts, daysUntil } from '../when';

/**
 * What a client most needs from this page: when to be in court, set like an entry on a cause list.
 * The one solid block of colour in the portal, so nothing competes with it.
 */
export function NextHearingCard({ hearing }: { hearing: PortalHearing | undefined }) {
  const { t, i18n } = useTranslation();

  if (!hearing) {
    return (
      <section aria-labelledby="next-hearing" className="rounded-xl border bg-card p-4">
        <h2 id="next-hearing" className="type-subheading">
          {t('portal.hearing.none')}
        </h2>
        <p className="type-small text-muted-foreground">{t('portal.hearing.noneBody')}</p>
      </section>
    );
  }

  const date = dateParts(hearing.date, i18n.language);
  const days = daysUntil(hearing.date);
  const away =
    days <= 0
      ? t('portal.hearing.today')
      : days === 1
        ? t('portal.hearing.tomorrow')
        : t('portal.hearing.inDays', { count: days });

  return (
    <section
      aria-labelledby="next-hearing"
      className="flex flex-col gap-4 rounded-xl bg-primary p-5 text-primary-foreground"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="next-hearing" className="type-subheading">
          {t('portal.hearing.title')}
        </h2>
        <p className="type-body font-semibold">{away}</p>
      </div>
      <p className="sr-only">{date.full}</p>
      <div aria-hidden="true" className="flex items-center gap-4">
        <span className="type-figures text-7xl leading-none font-semibold">{date.day}</span>
        <span className="flex flex-col">
          <span className="type-heading">{date.weekday}</span>
          <span className="type-lead">{date.month}</span>
        </span>
      </div>
      <div className="flex flex-col gap-1 border-t border-primary-foreground/30 pt-3">
        <p className="type-heading">
          {hearing.time ? <bdi>{hearing.time}</bdi> : t('portal.hearing.timeNotFixed')}
        </p>
        <p className="type-body" dir="auto">
          {hearing.court ?? t('portal.hearing.courtUnknown')}
        </p>
        <p className="type-body" dir="auto">
          {hearing.purpose}
        </p>
      </div>
    </section>
  );
}
