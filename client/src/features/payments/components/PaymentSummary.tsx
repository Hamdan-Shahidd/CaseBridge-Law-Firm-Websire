import { formatRupees, type PaymentView } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { formatDay, formatTime } from '@/lib/dates';

export function PaymentFacts({ payment }: { payment: PaymentView }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="flex flex-col gap-1 rounded-xl border bg-card p-4">
      <p>
        {payment.booking
          ? t('pay.forBooking', {
              lawyer: payment.booking.lawyerName,
              day: formatDay(payment.booking.start, i18n.language),
              time: formatTime(payment.booking.start, i18n.language),
            })
          : t('pay.forInvoice', { number: payment.invoiceNumber ?? '' })}
      </p>
      <p className="type-subheading">
        {t('pay.amount')}: <bdi dir="ltr">{formatRupees(payment.amount)}</bdi>
      </p>
    </div>
  );
}

const OUTCOMES = {
  paid: { variant: 'success', text: 'pay.bookingPaid' },
  failed: { variant: 'destructive', text: 'pay.failed' },
  expired: { variant: 'warning', text: 'pay.expired' },
  refund_pending: { variant: 'info', text: 'pay.refunding' },
  refunded: { variant: 'info', text: 'pay.refunding' },
  refund_failed: { variant: 'info', text: 'pay.refunding' },
} as const;

/** How a finished payment ended, and where to go from there. */
export function PaymentOutcome({ payment }: { payment: PaymentView }) {
  const { t } = useTranslation();
  if (payment.status === 'pending') return null;
  const outcome = OUTCOMES[payment.status];
  const invoice = payment.kind === 'invoice';
  const text = payment.status === 'paid' && invoice ? 'pay.invoicePaid' : outcome.text;
  const next = invoice
    ? { to: '/portal', label: t('pay.portal') }
    : payment.status === 'paid'
      ? { to: '/', label: t('pay.home') }
      : { to: '/book', label: t('pay.bookAgain') };

  return (
    <div className="flex flex-col items-start gap-4">
      <Alert variant={outcome.variant} role="status">
        <AlertDescription>{t(text)}</AlertDescription>
      </Alert>
      <Button asChild size="lg" variant="outline">
        <Link to={next.to}>{next.label}</Link>
      </Button>
    </div>
  );
}
