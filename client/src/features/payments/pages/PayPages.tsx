/**
 * Where a payer lands: the demo page that stands in for the payment company, and the page they
 * return to from Safepay. The key in the address's fragment proves it is their payment.
 */
import type { PaymentView } from '@casebridge/shared';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useParams } from 'react-router';
import { PageHeader } from '@/components/content/PageHeader';
import { QueryState } from '@/components/data/QueryState';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { usePageMeta } from '@/lib/seo';
import { CHECK_EVERY_MS, CHECKS, useDemoPayment, usePayment } from '../api/payments';
import { PaymentFacts, PaymentOutcome } from '../components/PaymentSummary';

/** Safepay may add to the address, so only the key at the start of the fragment is read. */
const keyIn = (hash: string) => /^#([A-Za-z0-9_-]{43})/.exec(hash)?.[1] ?? null;

function PayLayout({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: string;
  children: (id: string, paymentKey: string) => ReactNode;
}) {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const paymentKey = keyIn(useLocation().hash);
  usePageMeta({ title, description: title, noIndex: true });

  return (
    <div className="mx-auto flex w-full max-w-prose flex-col gap-6">
      <PageHeader title={title} lead={lead} />
      {paymentKey ? (
        children(id, paymentKey)
      ) : (
        <Alert variant="warning" role="alert">
          <AlertDescription>{t('pay.noKey')}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function Demo({ id, paymentKey }: { id: string; paymentKey: string }) {
  const { t } = useTranslation();
  const payment = usePayment(id, paymentKey);
  const choose = useDemoPayment(id, paymentKey);

  return (
    <QueryState query={payment} loadingLabel={t('pay.loading')} errorMessage={t('pay.loadFailed')}>
      {(data: PaymentView) => (
        <div className="flex flex-col gap-4">
          <PaymentFacts payment={data} />
          {choose.isError && <ApiErrorAlert error={choose.error} />}
          {data.status === 'pending' && data.demo ? (
            <div className="flex flex-wrap gap-3">
              <Button
                size="lg"
                disabled={choose.isPending}
                onClick={() => choose.mutate('success')}
              >
                {choose.isPending && <Spinner />}
                {t('pay.succeed')}
              </Button>
              <Button
                size="lg"
                variant="outline"
                disabled={choose.isPending}
                onClick={() => choose.mutate('failure')}
              >
                {t('pay.fail')}
              </Button>
            </div>
          ) : (
            <PaymentOutcome payment={data} />
          )}
        </div>
      )}
    </QueryState>
  );
}

function Return({ id, paymentKey }: { id: string; paymentKey: string }) {
  const { t } = useTranslation();
  const payment = usePayment(id, paymentKey);
  // The query stops asking by itself after about this long.
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setGaveUp(true), CHECKS * CHECK_EVERY_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <QueryState query={payment} loadingLabel={t('pay.loading')} errorMessage={t('pay.loadFailed')}>
      {(data: PaymentView) => (
        <div className="flex flex-col gap-4">
          <PaymentFacts payment={data} />
          {data.status === 'pending' ? (
            <div className="flex flex-col items-start gap-3">
              <p role="status" className="flex items-start gap-2">
                {payment.isFetching && <Spinner />}
                {t('pay.checking')}
              </p>
              {gaveUp && (
                <p className="type-small text-muted-foreground">{t('pay.stillChecking')}</p>
              )}
              <Button
                variant="outline"
                disabled={payment.isFetching}
                onClick={() => void payment.refetch()}
              >
                {t('pay.checkAgain')}
              </Button>
            </div>
          ) : (
            <PaymentOutcome payment={data} />
          )}
        </div>
      )}
    </QueryState>
  );
}

export function DemoPaymentPage() {
  const { t } = useTranslation();
  return (
    <PayLayout title={t('pay.demoTitle')} lead={t('pay.demoBody')}>
      {(id, paymentKey) => <Demo id={id} paymentKey={paymentKey} />}
    </PayLayout>
  );
}

export function PaymentReturnPage() {
  const { t } = useTranslation();
  return (
    <PayLayout title={t('pay.returnTitle')}>
      {(id, paymentKey) => <Return id={id} paymentKey={paymentKey} />}
    </PayLayout>
  );
}
