import type { PortalCaseDetail } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useEventHeading } from '@/features/cases/useEventHeading';
import { formatDate } from '@/lib/dates';

const FIRST = 5;

type Entry = PortalCaseDetail['events'][number];

function Item({ event }: { event: Entry }) {
  const { i18n } = useTranslation();
  const heading = useEventHeading({ forClient: true })(event);

  return (
    <li className="flex flex-col gap-1 border-s-2 ps-4">
      <p className="type-small text-muted-foreground">{formatDate(event.date, i18n.language)}</p>
      <p className="type-body wrap-anywhere" dir="auto">
        {heading}
      </p>
    </li>
  );
}

/** The case's timeline, newest first. A long one starts short, to keep the page readable. */
export function CaseHistory({ events }: { events: PortalCaseDetail['events'] }) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const shown = all ? events : events.slice(0, FIRST);

  return (
    <section aria-labelledby="history-title" className="flex flex-col gap-3">
      <h2 id="history-title" className="type-heading">
        {t('portal.history')}
      </h2>
      {events.length === 0 ? (
        <p className="text-muted-foreground">{t('portal.historyEmpty')}</p>
      ) : (
        <ol className="flex flex-col gap-4">
          {shown.map((event, index) => (
            <Item key={`${event.type}-${event.date}-${index}`} event={event} />
          ))}
        </ol>
      )}
      {shown.length < events.length && (
        <Button variant="outline" className="h-11 self-start" onClick={() => setAll(true)}>
          {t('portal.showAll', { count: events.length })}
        </Button>
      )}
    </section>
  );
}
