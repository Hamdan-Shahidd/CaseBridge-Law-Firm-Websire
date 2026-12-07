import type { Invoice } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { useApiErrorMessage } from '@/components/form/errors';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import {
  BILLING_PAGE_SIZE,
  useDownloadInvoice,
  usePortalInvoices,
} from '@/features/billing/api/billing';
import { calendarDay } from '@/features/billing/components/dates';
import { InvoiceStatusBadge } from '@/features/billing/components/InvoiceStatusBadge';
import { Rupees } from '@/features/billing/components/money';
import { useInvoiceCheckout, usePaymentTerms } from '@/features/payments/api/payments';
import { browser } from '@/lib/browser';
import { PortalCaseLayout } from './PortalCaseLayout';

function Item({ invoice, online, demo }: { invoice: Invoice; online: boolean; demo: boolean }) {
  const { t, i18n } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const checkout = useInvoiceCheckout();
  const download = useDownloadInvoice('portal');
  const failed = (error: unknown) => toast.error(errorMessage(error));
  // Stays busy once the checkout is open, so a second tap cannot start a second payment.
  const leaving = checkout.isPending || checkout.isSuccess;

  return (
    <li className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col">
          <span className="type-body font-semibold">
            <bdi>{invoice.number}</bdi>
          </span>
          <span className="type-small text-muted-foreground">
            {t('billing.due')}: {calendarDay(invoice.dueDate, i18n.language)}
          </span>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Rupees paisa={invoice.total} />
          <InvoiceStatusBadge invoice={invoice} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {invoice.status === 'issued' && online && (
          <Button
            size="lg"
            disabled={leaving}
            onClick={() =>
              checkout.mutate(invoice.id, {
                onSuccess: ({ redirectUrl }) => browser.loadPage(redirectUrl),
                onError: failed,
              })
            }
          >
            {leaving && <Spinner />}
            {t('portal.pay')}
          </Button>
        )}
        <Button
          size="lg"
          variant="outline"
          disabled={download.isPending}
          onClick={() => download.mutate(invoice, { onError: failed })}
        >
          {t('billing.download')}
        </Button>
      </div>
      {invoice.status === 'issued' && online && demo && (
        <p className="type-small text-muted-foreground">{t('payments.demoNote')}</p>
      )}
    </li>
  );
}

function Invoices({ caseId }: { caseId: string }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const invoices = usePortalInvoices(caseId, page);
  // Without an answer about payment, invoices are still shown and downloaded.
  const terms = usePaymentTerms();

  return (
    <QueryState
      query={invoices}
      loadingLabel={t('billing.loading')}
      errorMessage={t('billing.loadFailed')}
      empty={{
        when: (data) => data.total === 0,
        title: t('portal.noInvoicesTitle'),
        description: t('portal.noInvoices'),
      }}
    >
      {(data) => (
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col divide-y rounded-xl border bg-card">
            {data.items.map((invoice) => (
              <Item
                key={invoice.id}
                invoice={invoice}
                online={terms.data?.online ?? false}
                demo={terms.data?.demo ?? false}
              />
            ))}
          </ul>
          <Pagination
            page={data.page}
            total={data.total}
            limit={BILLING_PAGE_SIZE}
            onChange={setPage}
          />
        </div>
      )}
    </QueryState>
  );
}

export function PortalInvoicesPage() {
  const { t } = useTranslation();
  return (
    <PortalCaseLayout back="case" title={t('portal.invoices')}>
      {(detail) => (
        <>
          <h1 className="type-title">{t('portal.invoices')}</h1>
          <Invoices caseId={detail.case.id} />
        </>
      )}
    </PortalCaseLayout>
  );
}
