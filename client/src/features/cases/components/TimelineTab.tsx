import { can, type CaseDetail, type CaseEvent } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { useApiErrorMessage } from '@/components/form/errors';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/features/auth/auth-context';
import { formatDate } from '@/lib/dates';
import { ENTRIES_PER_PAGE, useHideEvent, useTimeline } from '../api/cases';
import { useEventHeading } from '../useEventHeading';
import { AddEventDialog } from './AddEventDialog';
import { ConfirmButton } from './ConfirmButton';

type Hide = ((eventId: string) => void) | undefined;

function Entry({ event, hide }: { event: CaseEvent; hide: Hide }) {
  const { t, i18n } = useTranslation();
  const heading = useEventHeading()(event);

  return (
    <li className="flex flex-col gap-1 border-s-2 ps-4">
      <p className="type-small text-muted-foreground">
        {formatDate(event.date, i18n.language)}
        {event.manual && <> · {t(`cases.timeline.types.${event.type}`)}</>}
        {event.createdByName && (
          <>
            {' · '}
            <bdi>{event.createdByName}</bdi>
          </>
        )}
      </p>
      <p className="type-body wrap-anywhere" dir="auto">
        {heading}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={event.visibleToClient ? 'info' : 'outline'}>
          {t(event.visibleToClient ? 'cases.shared' : 'cases.internal')}
        </Badge>
        {event.manual && hide && (
          <ConfirmButton
            size="sm"
            label={t('cases.hide')}
            name={t('cases.timeline.hideNamed', { title: heading })}
            title={t('cases.timeline.hideTitle')}
            body={t('cases.timeline.hideBody')}
            confirm={t('cases.hide')}
            onConfirm={() => hide(event.id)}
          />
        )}
      </div>
    </li>
  );
}

export function TimelineTab({ record }: { record: CaseDetail }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const errorMessage = useApiErrorMessage();
  const [page, setPage] = useState(1);
  const events = useTimeline(record.id, page);
  const hideEvent = useHideEvent(record.id);
  const editable =
    record.isActive && auth.status === 'authenticated' && can(auth.user.role, 'cases.write');

  const hide = (eventId: string) =>
    hideEvent.mutate(eventId, {
      onSuccess: () => toast.success(t('cases.timeline.hidden')),
      onError: (error) => toast.error(errorMessage(error)),
    });

  return (
    <div className="flex max-w-prose flex-col gap-5">
      {editable && <AddEventDialog caseId={record.id} />}
      <QueryState
        query={events}
        loadingLabel={t('cases.timeline.loading')}
        errorMessage={t('cases.timeline.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('cases.timeline.emptyTitle'),
          description: t('cases.timeline.emptyBody'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <ol className="flex flex-col gap-5">
              {data.items.map((event) => (
                <Entry key={event.id} event={event} hide={editable ? hide : undefined} />
              ))}
            </ol>
            <Pagination
              page={data.page}
              total={data.total}
              limit={ENTRIES_PER_PAGE}
              onChange={setPage}
            />
          </div>
        )}
      </QueryState>
    </div>
  );
}
