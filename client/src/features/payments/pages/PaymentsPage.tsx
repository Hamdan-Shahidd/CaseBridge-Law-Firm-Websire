import {
  can,
  formatRupees,
  PAYMENT_STATUSES,
  type PaymentRecord,
  type PaymentStatus,
} from '@casebridge/shared';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PageHeader } from '@/components/content/PageHeader';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { useApiErrorMessage } from '@/components/form/errors';
import { Badge } from '@/components/ui/badge';
import { Field, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { useAuth } from '@/features/auth/auth-context';
import { Rupees } from '@/features/billing/components/money';
import { ConfirmButton } from '@/features/cases/components/ConfirmButton';
import { formatDateTime } from '@/lib/dates';
import { usePageMeta } from '@/lib/seo';
import { PAYMENTS_PER_PAGE, usePayments, useRefund } from '../api/payments';

const VARIANTS = {
  pending: 'outline',
  paid: 'success',
  failed: 'outline',
  expired: 'outline',
  refund_pending: 'warning',
  refunded: 'info',
  refund_failed: 'destructive',
} as const;

function Refund({ payment }: { payment: PaymentRecord }) {
  const { t } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const refund = useRefund(payment.id);
  const words = { amount: formatRupees(payment.amount), payer: payment.payer };
  const send = (byHand: boolean) =>
    refund.mutate(byHand, {
      onSuccess: () => toast.success(t('payments.refunded')),
      onError: (error) => toast.error(errorMessage(error)),
    });

  return (
    <div className="flex flex-wrap gap-2">
      <ConfirmButton
        size="sm"
        label={t('payments.refund')}
        title={t('payments.refundTitle', words)}
        body={t('payments.refundBody')}
        confirm={t('payments.refund')}
        disabled={refund.isPending}
        onConfirm={() => send(false)}
      />
      {payment.status === 'refund_failed' && (
        <ConfirmButton
          size="sm"
          label={t('payments.byHand')}
          title={t('payments.byHandTitle', words)}
          body={t('payments.byHandBody')}
          confirm={t('payments.byHand')}
          disabled={refund.isPending}
          onConfirm={() => send(true)}
        />
      )}
    </div>
  );
}

function Item({ payment, mayRefund }: { payment: PaymentRecord; mayRefund: boolean }) {
  const { t, i18n } = useTranslation();
  return (
    <li className="flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <span className="type-body font-semibold">
            <bdi>{payment.payer}</bdi>
          </span>
          <span className="type-small">
            <bdi>{payment.reference}</bdi>
          </span>
          <span className="type-caption text-muted-foreground">
            {formatDateTime(payment.createdAt, i18n.language)} ·{' '}
            {t(`payments.providers.${payment.provider}`)}
          </span>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Rupees paisa={payment.amount} />
          <Badge variant={VARIANTS[payment.status]}>
            {t(`payments.statuses.${payment.status}`)}
          </Badge>
        </div>
      </div>
      {payment.note && (
        <p className="type-small text-muted-foreground" dir="auto">
          {payment.note}
        </p>
      )}
      {mayRefund && payment.canRefund && <Refund payment={payment} />}
    </li>
  );
}

export function PaymentsPage() {
  const { t } = useTranslation();
  const auth = useAuth();
  const [filters, setFilters] = useState<{ page: number; status: PaymentStatus | '' }>({
    page: 1,
    status: '',
  });
  const payments = usePayments(filters);
  const statusId = useId();
  const mayRefund = auth.status === 'authenticated' && can(auth.user.role, 'payments.refund');
  usePageMeta({ title: t('payments.title'), description: t('payments.lead'), noIndex: true });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('payments.title')} lead={t('payments.lead')} />
      <Field className="max-w-60">
        <FieldLabel htmlFor={statusId}>{t('payments.statusFilter')}</FieldLabel>
        <NativeSelect
          id={statusId}
          className="w-full"
          value={filters.status}
          onChange={(event) =>
            setFilters({ page: 1, status: event.target.value as PaymentStatus | '' })
          }
        >
          <NativeSelectOption value="">{t('payments.all')}</NativeSelectOption>
          {PAYMENT_STATUSES.map((status) => (
            <NativeSelectOption key={status} value={status}>
              {t(`payments.statuses.${status}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <QueryState
        query={payments}
        loadingLabel={t('payments.loading')}
        errorMessage={t('payments.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('payments.emptyTitle'),
          description: t('payments.empty'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <ul className="flex flex-col divide-y rounded-xl border bg-card">
              {data.items.map((payment) => (
                <Item key={payment.id} payment={payment} mayRefund={mayRefund} />
              ))}
            </ul>
            <Pagination
              page={data.page}
              total={data.total}
              limit={PAYMENTS_PER_PAGE}
              onChange={(page) => setFilters({ ...filters, page })}
            />
          </div>
        )}
      </QueryState>
    </div>
  );
}
