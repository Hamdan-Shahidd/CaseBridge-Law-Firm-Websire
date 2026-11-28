import { BOOKING_ERRORS, linkTokenSchema, type PublicBooking } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useParams } from 'react-router';
import { toast } from 'sonner';
import { PageHeader } from '@/components/content/PageHeader';
import { QueryState } from '@/components/data/QueryState';
import { useApiErrorMessage } from '@/components/form/errors';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { ApiError } from '@/lib/api';
import { formatDay, formatTime } from '@/lib/dates';
import { usePageMeta } from '@/lib/seo';
import { useCancelBooking, useManagedBooking, useReschedule, useSlots } from '../api/booking';
import { BookingSummary } from '../components/BookingSummary';
import { ModeChoice } from '../components/ModeChoice';
import { SlotPicker } from '../components/SlotPicker';

function Reschedule({
  booking,
  slug,
  token,
  onDone,
}: {
  booking: PublicBooking;
  slug: string;
  token: string;
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const slots = useSlots(slug);
  const move = useReschedule(booking.id, token);
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState(booking.mode);

  return (
    <section aria-labelledby="reschedule-title" className="flex flex-col gap-5">
      <h2 id="reschedule-title" className="type-heading">
        {t('booking.manage.chooseTime')}
      </h2>
      {move.error && (
        <Alert variant="warning" className="max-w-prose">
          <AlertDescription>{errorMessage(move.error)}</AlertDescription>
        </Alert>
      )}
      <QueryState
        query={slots}
        loadingLabel={t('booking.loadingTimes')}
        errorMessage={t('booking.timesFailed')}
        empty={{
          when: (data) => data.days.length === 0,
          title: t('booking.noTimesTitle'),
          description: t('booking.noTimes'),
        }}
      >
        {(data) => {
          const offered = data.modes.includes(mode) ? mode : (data.modes[0] ?? 'in_person');
          const stillOpen = data.days.some((day) => day.slots.some((s) => s.start === selected));
          return (
            <div className="flex flex-col gap-5">
              <ModeChoice modes={data.modes} value={offered} onChange={setMode} />
              <SlotPicker
                days={data.days}
                selected={stillOpen ? selected : null}
                onSelect={setSelected}
              />
              <Button
                size="lg"
                className="self-start"
                disabled={!stillOpen || move.isPending}
                onClick={() =>
                  selected &&
                  move.mutate(
                    { start: selected, mode: offered },
                    {
                      onSuccess: () => {
                        toast.success(t('booking.manage.moved'));
                        onDone();
                      },
                    },
                  )
                }
              >
                {move.isPending && <Spinner />}
                {selected && stillOpen
                  ? t('booking.manage.moveTo', {
                      day: formatDay(selected, i18n.language),
                      time: formatTime(selected, i18n.language),
                    })
                  : t('booking.manage.move')}
              </Button>
            </div>
          );
        }}
      </QueryState>
      <Button variant="ghost" className="self-start" onClick={onDone}>
        {t('booking.manage.keep')}
      </Button>
    </section>
  );
}

function Managed({ booking, token }: { booking: PublicBooking; token: string }) {
  const { t } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const cancel = useCancelBooking(booking.id, token);
  const [moving, setMoving] = useState(false);
  const cancelled = booking.status === 'cancelled';

  return (
    <div className="flex flex-col gap-6">
      {cancelled && (
        <Alert variant="info" role="status" className="max-w-prose">
          <AlertDescription>{t('booking.manage.cancelled')}</AlertDescription>
        </Alert>
      )}
      {!cancelled && !booking.canChange && (
        <Alert variant="info" className="max-w-prose">
          <AlertDescription>{t('booking.manage.closed')}</AlertDescription>
        </Alert>
      )}
      {cancel.error && (
        <Alert variant="destructive" className="max-w-prose">
          <AlertDescription>{errorMessage(cancel.error)}</AlertDescription>
        </Alert>
      )}
      <div className="max-w-prose">
        <BookingSummary
          lawyerName={booking.lawyerName}
          start={booking.start}
          end={booking.end}
          mode={booking.mode}
          meetingUrl={cancelled ? null : booking.meetingUrl}
        />
      </div>

      {cancelled ? (
        <Button asChild size="lg" className="self-start">
          <Link to="/book">{t('booking.manage.bookAgain')}</Link>
        </Button>
      ) : !booking.canChange ? (
        <Button asChild size="lg" variant="outline" className="self-start">
          <Link to="/contact">{t('public.contactOffice')}</Link>
        </Button>
      ) : moving && booking.lawyerSlug ? (
        <Reschedule
          booking={booking}
          slug={booking.lawyerSlug}
          token={token}
          onDone={() => setMoving(false)}
        />
      ) : (
        <div className="flex flex-wrap gap-3">
          {booking.lawyerSlug && (
            <Button size="lg" onClick={() => setMoving(true)}>
              {t('booking.manage.newTime')}
            </Button>
          )}
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button size="lg" variant="destructive-soft" disabled={cancel.isPending}>
                {t('booking.manage.cancel')}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t('booking.manage.cancelTitle')}</AlertDialogTitle>
                <AlertDialogDescription>{t('booking.manage.cancelBody')}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t('booking.manage.keep')}</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={() => cancel.mutate(undefined)}>
                  {t('booking.manage.cancel')}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      )}
    </div>
  );
}

function DeadLink() {
  const { t } = useTranslation();
  return (
    <div role="alert" className="flex max-w-prose flex-col items-start gap-3">
      <p>{t('booking.manage.deadLink')}</p>
      <Button asChild variant="outline">
        <Link to="/contact">{t('public.contactOffice')}</Link>
      </Button>
    </div>
  );
}

export function ManageBookingPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const { hash } = useLocation();
  // The secret stays after the # so that reloading the page still works. Browsers never send it.
  const candidate = hash.slice(1);
  const token = linkTokenSchema.safeParse(candidate).success ? candidate : null;
  const booking = useManagedBooking(id, token);
  usePageMeta({
    title: t('booking.manage.title'),
    description: t('booking.manage.title'),
    noIndex: true,
  });

  const gone =
    token === null ||
    (booking.error instanceof ApiError &&
      booking.error.status < 500 &&
      booking.error.code !== 'RATE_LIMITED' &&
      booking.error.code !== BOOKING_ERRORS.tooLate);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('booking.manage.title')} />
      {gone ? (
        <DeadLink />
      ) : (
        <QueryState
          query={booking}
          loadingLabel={t('booking.manage.loading')}
          errorMessage={t('booking.manage.loadFailed')}
        >
          {(data) => <Managed booking={data} token={token} />}
        </QueryState>
      )}
    </div>
  );
}
