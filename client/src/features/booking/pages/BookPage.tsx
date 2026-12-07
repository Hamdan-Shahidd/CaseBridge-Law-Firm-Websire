import { currentLanguage } from '@/i18n/language';
import {
  bookingDetailsSchema,
  BOOKING_ERRORS,
  formatRupees,
  HOLD_MINUTES,
  PAYMENT_ERRORS,
  type BookingDetailsInput,
  type ConsultationMode,
  type PaymentTerms,
  type PublicBooking,
} from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useController, useForm, type UseFormReturn } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import type { z } from 'zod';
import { PageHeader } from '@/components/content/PageHeader';
import { QueryState } from '@/components/data/QueryState';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { applyApiFieldErrors, hasFieldErrors } from '@/components/form/errors';
import { FormField } from '@/components/form/FormField';
import { TextareaField } from '@/components/form/TextareaField';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/features/auth/auth-context';
import { useBookingCheckout, usePaymentTerms } from '@/features/payments/api/payments';
import { useLawyer } from '@/features/public/api/content';
import { ApiError } from '@/lib/api';
import { browser } from '@/lib/browser';
import { formatDay, formatTime } from '@/lib/dates';
import { usePageMeta } from '@/lib/seo';
import { useConfirmBooking, useHoldSlot, useReleaseHold, useSlots } from '../api/booking';
import { BookingSummary } from '../components/BookingSummary';
import { HoldTimer } from '../components/HoldTimer';
import { LawyerStep } from '../components/LawyerStep';
import { ModeChoice } from '../components/ModeChoice';
import { SlotPicker } from '../components/SlotPicker';

type Details = z.input<typeof bookingDetailsSchema>;
type DetailsForm = UseFormReturn<Details, unknown, z.output<typeof bookingDetailsSchema>>;

interface Hold {
  id: string;
  holdToken: string;
  start: string;
  end: string;
  mode: ConsultationMode;
  /** When the hold ends, measured on this device's clock, which may be set wrong. */
  deadline: number;
}

type Step = 'lawyer' | 'time' | 'details' | 'review' | 'done';

const STEP_NUMBER = { lawyer: 1, time: 2, details: 3, review: 4, done: 4 } as const;

type Notice = 'slotTaken' | 'slotUnavailable' | 'holdExpired' | null;

const noticeFor = (error: unknown): Notice => {
  if (!(error instanceof ApiError)) return null;
  if (error.code === BOOKING_ERRORS.slotTaken) return 'slotTaken';
  if (error.code === BOOKING_ERRORS.slotUnavailable) return 'slotUnavailable';
  if (error.code === BOOKING_ERRORS.holdExpired) return 'holdExpired';
  return null;
};

/** What is payable to confirm, said plainly before the button that starts it. */
function Fee({ terms }: { terms: PaymentTerms }) {
  const { t } = useTranslation();
  const { booking, demo } = terms;
  const words = { amount: formatRupees(booking.amountDue), fee: formatRupees(booking.fee) };
  return (
    <Alert variant="info" role="note">
      <AlertTitle>{t('booking.feeTitle')}</AlertTitle>
      <AlertDescription>
        <p>{t(booking.charge === 'deposit' ? 'booking.feeDeposit' : 'booking.feeFull', words)}</p>
        <p>{t('booking.feeRefund')}</p>
        {demo && <p>{t('payments.demoNote')}</p>}
      </AlertDescription>
    </Alert>
  );
}

/** The step's heading. It takes the focus when the step changes, so nobody is left behind. */
function StepHeading({ step, moved }: { step: Step; moved: boolean }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (moved) ref.current?.focus();
  }, [step, moved]);

  return (
    <h2 ref={ref} tabIndex={-1} className="type-heading outline-none">
      <span className="block type-small font-normal text-muted-foreground">
        {t('booking.stepOf', { step: STEP_NUMBER[step], total: 4 })}
      </span>
      {t(`booking.steps.${step}`)}
    </h2>
  );
}

function TimeStep({
  slug,
  starting,
  holding,
  onHold,
}: {
  slug: string;
  starting: { start: string | null; mode: ConsultationMode };
  holding: boolean;
  onHold: (start: string, mode: ConsultationMode) => void;
}) {
  const { t } = useTranslation();
  const slots = useSlots(slug);
  const [selected, setSelected] = useState(starting.start);
  const [mode, setMode] = useState(starting.mode);

  return (
    <QueryState
      query={slots}
      loadingLabel={t('booking.loadingTimes')}
      errorMessage={t('booking.timesFailed')}
      empty={{
        when: (data) => data.days.length === 0,
        title: t('booking.noTimesTitle'),
        description: t('booking.noTimes'),
        action: (
          <Button asChild variant="outline">
            <Link to="/contact">{t('public.contactOffice')}</Link>
          </Button>
        ),
      }}
    >
      {(data) => {
        const offered = data.modes.includes(mode) ? mode : (data.modes[0] ?? 'in_person');
        // A time that vanished from the refreshed list is no longer selected.
        const stillOpen = data.days.some((day) => day.slots.some((s) => s.start === selected));
        return (
          <div className="flex flex-col gap-6">
            <ModeChoice modes={data.modes} value={offered} onChange={setMode} />
            <SlotPicker
              days={data.days}
              selected={stillOpen ? selected : null}
              onSelect={setSelected}
            />
            <Button
              size="lg"
              className="self-start"
              disabled={!stillOpen || holding}
              onClick={() => selected && onHold(selected, offered)}
            >
              {holding && <Spinner />}
              {holding ? t('booking.holding') : t('booking.holdTime')}
            </Button>
          </div>
        );
      }}
    </QueryState>
  );
}

function DetailsStep({
  form,
  signedIn,
  onNext,
}: {
  form: DetailsForm;
  signedIn: boolean;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  const accountId = useId();
  const { errors } = form.formState;
  const account = useController({ control: form.control, name: 'createAccount' }).field;
  const onSubmit = form.handleSubmit(onNext);

  return (
    <form
      onSubmit={(event) => void onSubmit(event)}
      noValidate
      className="flex max-w-prose flex-col gap-5"
    >
      <FieldGroup>
        <FormField
          label={t('public.contact.name')}
          autoComplete="name"
          dir="auto"
          error={errors.name}
          {...form.register('name')}
        />
        <FormField
          label={t('public.contact.phone')}
          type="tel"
          autoComplete="tel"
          error={errors.phone}
          {...form.register('phone')}
        />
        <FormField
          label={t('public.contact.email')}
          description={t('booking.emailHint')}
          type="email"
          autoComplete="email"
          inputMode="email"
          error={errors.email}
          {...form.register('email')}
        />
        <TextareaField
          label={t('booking.summary')}
          description={t('public.contact.messageHint')}
          rows={5}
          dir="auto"
          error={errors.summary}
          {...form.register('summary')}
        />
        {!signedIn && (
          <Field orientation="horizontal">
            <Checkbox
              id={accountId}
              checked={account.value ?? false}
              onCheckedChange={(checked) => account.onChange(checked === true)}
            />
            <div className="flex flex-col gap-1">
              <FieldLabel htmlFor={accountId}>{t('booking.createAccount')}</FieldLabel>
              <FieldDescription>{t('booking.createAccountHint')}</FieldDescription>
            </div>
          </Field>
        )}
      </FieldGroup>
      <p className="type-small text-muted-foreground">
        {t('booking.consent')}{' '}
        <Link to="/privacy" className="text-primary underline underline-offset-4">
          {t('public.privacy.title')}
        </Link>
      </p>
      <Button type="submit" size="lg" className="self-start">
        {t('booking.review')}
      </Button>
    </form>
  );
}

function Done({ booking, email }: { booking: PublicBooking; email: string }) {
  const { t } = useTranslation();

  return (
    <div className="flex max-w-prose flex-col items-start gap-4">
      <Alert variant="success" role="status">
        <AlertDescription>
          {t('booking.confirmed')} <bdi>{email}</bdi>
        </AlertDescription>
      </Alert>
      <BookingSummary
        lawyerName={booking.lawyerName}
        start={booking.start}
        end={booking.end}
        mode={booking.mode}
        meetingUrl={booking.meetingUrl}
      />
      <p>{t('booking.confirmedNext')}</p>
      <Button asChild variant="outline">
        <Link to="/">{t('notFound.back')}</Link>
      </Button>
    </div>
  );
}

export function BookPage() {
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const [params] = useSearchParams();
  const [area, setArea] = useState(params.get('area') ?? '');
  const [slug, setSlug] = useState(params.get('lawyer') ?? '');
  const [step, setStep] = useState<Step>(slug ? 'time' : 'lawyer');
  const [moved, setMoved] = useState(false);
  const [hold, setHold] = useState<Hold | null>(null);
  const [previous, setPrevious] = useState<{ start: string | null; mode: ConsultationMode }>({
    start: null,
    mode: 'in_person',
  });
  const [notice, setNotice] = useState<Notice>(null);
  const lawyer = useLawyer(slug, slug !== '');
  const holdSlot = useHoldSlot();
  const release = useReleaseHold();
  const confirm = useConfirmBooking();
  const terms = usePaymentTerms();
  const checkout = useBookingCheckout();
  const form = useForm({
    resolver: zodResolver(bookingDetailsSchema),
    defaultValues: {
      name: '',
      email: '',
      phone: '',
      summary: '',
      createAccount: false,
    } as Details,
  });
  usePageMeta({ title: t('booking.title'), description: t('booking.metaDescription') });

  const goTo = (next: Step) => {
    setMoved(true);
    setStep(next);
  };

  const dropHold = () => {
    if (hold) release.mutate({ id: hold.id, holdToken: hold.holdToken });
    setHold(null);
    confirm.reset();
    checkout.reset();
  };

  const expire = useCallback(() => {
    setHold(null);
    setNotice('holdExpired');
    setMoved(true);
    setStep('time');
  }, []);

  const placeHold = (start: string, mode: ConsultationMode) => {
    setNotice(null);
    setPrevious({ start, mode });
    holdSlot.mutate(
      { lawyerSlug: slug, start, mode, ...(area && { practiceAreaSlug: area }) },
      {
        onSuccess: ({ booking, holdToken }) => {
          setHold({
            id: booking.id,
            holdToken,
            start: booking.start,
            end: booking.end,
            mode,
            deadline: Date.now() + HOLD_MINUTES * 60_000,
          });
          goTo('details');
        },
        onError: (error) => setNotice(noticeFor(error)),
      },
    );
  };

  const due = terms.data?.booking.required ? terms.data : null;
  // Stays busy while the payment page opens, so a second tap cannot start a second payment.
  const busy = confirm.isPending || checkout.isPending || checkout.isSuccess;

  /** A time that is gone sends the visitor back to choose; a refused detail to the form. */
  const refused = (error: unknown) => {
    // A hold that no longer exists is gone for the same practical reason.
    const why =
      error instanceof ApiError && error.status === 404 ? 'holdExpired' : noticeFor(error);
    if (why) {
      setHold(null);
      setNotice(why);
      goTo('time');
    } else if (applyApiFieldErrors(error, form.setError, ['name', 'email', 'phone', 'summary'])) {
      goTo('details');
    }
  };

  const book = () => {
    if (!hold) return;
    const details: BookingDetailsInput = form.getValues();
    const request = {
      ...details,
      language: currentLanguage(),
      id: hold.id,
      holdToken: hold.holdToken,
    };
    if (due) {
      // The booking is confirmed once the payment is: the visitor leaves to make it.
      checkout.mutate(request, {
        onSuccess: ({ redirectUrl }) => browser.loadPage(redirectUrl),
        onError: refused,
      });
      return;
    }
    confirm.mutate(request, {
      onSuccess: () => {
        setHold(null);
        goTo('done');
      },
      onError: (error) => {
        // The Admin added a fee while this page was open: show it.
        if (error instanceof ApiError && error.code === PAYMENT_ERRORS.required) {
          void terms.refetch();
        }
        refused(error);
      },
    });
  };

  const holdError = holdSlot.error && !noticeFor(holdSlot.error) ? holdSlot.error : null;
  const failure = confirm.error ?? checkout.error;
  const confirmError = failure && !noticeFor(failure) && !hasFieldErrors(failure) ? failure : null;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={t('booking.title')}
        lead={step === 'done' ? undefined : t('booking.lead')}
      />
      <StepHeading step={step} moved={moved} />

      {notice && (
        <Alert variant="warning" className="max-w-prose">
          <AlertDescription>{t(`booking.notices.${notice}`)}</AlertDescription>
        </Alert>
      )}

      {step === 'lawyer' && (
        <LawyerStep
          area={area}
          onAreaChange={setArea}
          onChoose={(chosen) => {
            setSlug(chosen.slug);
            setPrevious({ start: null, mode: 'in_person' });
            setNotice(null);
            goTo('time');
          }}
        />
      )}

      {step === 'time' && (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-3">
            <p>
              {lawyer.data ? t('booking.with', { name: lawyer.data.name }) : null}
              {lawyer.isError && t('booking.lawyerGone')}
            </p>
            <Button
              variant="outline"
              onClick={() => {
                setSlug('');
                setNotice(null);
                holdSlot.reset();
                goTo('lawyer');
              }}
            >
              {t('booking.changeLawyer')}
            </Button>
          </div>
          <ApiErrorAlert error={holdError} />
          {!lawyer.isError && (
            <TimeStep
              key={slug}
              slug={slug}
              starting={previous}
              holding={holdSlot.isPending}
              onHold={placeHold}
            />
          )}
        </div>
      )}

      {hold && (step === 'details' || step === 'review') && (
        <div className="flex flex-col gap-6">
          <HoldTimer deadline={hold.deadline} onExpire={expire} />
          <div className="flex flex-wrap items-center gap-3">
            <p>
              {t('booking.chosen', {
                day: formatDay(hold.start, i18n.language),
                time: formatTime(hold.start, i18n.language),
              })}
            </p>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                dropHold();
                setPrevious((value) => ({ ...value, start: null }));
                goTo('time');
              }}
            >
              {t('booking.changeTime')}
            </Button>
          </div>
        </div>
      )}

      {hold && step === 'details' && (
        <DetailsStep
          form={form}
          signedIn={auth.status === 'authenticated'}
          onNext={() => goTo('review')}
        />
      )}

      {hold && step === 'review' && (
        <div className="flex max-w-prose flex-col gap-5">
          <ApiErrorAlert error={confirmError} />
          <BookingSummary
            lawyerName={lawyer.data?.name ?? ''}
            start={hold.start}
            end={hold.end}
            mode={hold.mode}
            visitor={form.getValues()}
          />
          {due && <Fee terms={due} />}
          <p className="type-small text-muted-foreground">{t('booking.changeRule')}</p>
          {terms.isError && (
            <p role="status" className="type-small">
              {t('booking.termsFailed')}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <Button size="lg" disabled={busy || terms.isPending} onClick={book}>
              {busy && <Spinner />}
              {due
                ? busy
                  ? t('booking.startingPayment')
                  : t('booking.payAndBook', { amount: formatRupees(due.booking.amountDue) })
                : busy
                  ? t('booking.confirming')
                  : t('booking.confirm')}
            </Button>
            <Button size="lg" variant="outline" disabled={busy} onClick={() => goTo('details')}>
              {t('booking.editDetails')}
            </Button>
          </div>
        </div>
      )}

      {step === 'done' && confirm.data && (
        <Done booking={confirm.data} email={form.getValues('email')} />
      )}
    </div>
  );
}
