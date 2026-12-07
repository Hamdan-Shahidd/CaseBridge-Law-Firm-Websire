import { DELIVERY_STATUSES, type Delivery } from '@casebridge/shared';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PageHeader } from '@/components/content/PageHeader';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { useApiErrorMessage } from '@/components/form/errors';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { formatDateTime } from '@/lib/dates';
import { usePageMeta } from '@/lib/seo';
import { LOG_PER_PAGE, useDeliveries, useRetryDelivery } from '../api/admin';

const VARIANTS = {
  pending: 'warning',
  sending: 'info',
  sent: 'success',
  failed: 'destructive',
} as const;

function Row({ delivery }: { delivery: Delivery }) {
  const { t, i18n } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const retry = useRetryDelivery();
  const when = (iso: string) => formatDateTime(iso, i18n.language);

  return (
    <li className="flex flex-col gap-1 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 type-body font-semibold wrap-anywhere" dir="auto">
          {delivery.subject}
        </p>
        <Badge variant={VARIANTS[delivery.status]}>
          {t(`delivery.statuses.${delivery.status}`)}
        </Badge>
      </div>
      <p className="flex flex-wrap gap-x-3 type-small text-muted-foreground">
        <bdi className="wrap-anywhere">{delivery.to}</bdi>
        <span>{when(delivery.createdAt)}</span>
        <span>
          {t('delivery.columns.attempts')}: {delivery.attempts}
        </span>
        {delivery.nextAttemptAt && delivery.attempts > 0 && (
          <span>{t('delivery.nextTry', { time: when(delivery.nextAttemptAt) })}</span>
        )}
      </p>
      {delivery.lastError && (
        <p className="type-small text-destructive wrap-anywhere">
          {t('delivery.error', { error: delivery.lastError })}
        </p>
      )}
      {delivery.status === 'failed' && (
        <Button
          size="sm"
          variant="outline"
          className="self-start"
          aria-label={t('delivery.retryNamed', { to: delivery.to })}
          disabled={retry.isPending}
          onClick={() =>
            retry.mutate(delivery.id, {
              onSuccess: () => toast.success(t('delivery.retried')),
              onError: (error) => toast.error(errorMessage(error)),
            })
          }
        >
          {t('delivery.retry')}
        </Button>
      )}
    </li>
  );
}

export function DeliveryPage() {
  const { t } = useTranslation();
  const statusId = useId();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const deliveries = useDeliveries({ status, type: '' }, page);
  usePageMeta({ title: t('delivery.title'), description: t('delivery.lead'), noIndex: true });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('delivery.title')} lead={t('delivery.lead')} />
      <Field className="max-w-48">
        <FieldLabel htmlFor={statusId}>{t('delivery.status')}</FieldLabel>
        <NativeSelect
          id={statusId}
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
        >
          <NativeSelectOption value="">{t('delivery.any')}</NativeSelectOption>
          {DELIVERY_STATUSES.map((value) => (
            <NativeSelectOption key={value} value={value}>
              {t(`delivery.statuses.${value}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <QueryState
        query={deliveries}
        loadingLabel={t('delivery.loading')}
        errorMessage={t('delivery.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('delivery.empty'),
          description: t('delivery.lead'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <ul className="flex flex-col divide-y rounded-xl border bg-card">
              {data.items.map((delivery) => (
                <Row key={delivery.id} delivery={delivery} />
              ))}
            </ul>
            <Pagination
              page={data.page}
              total={data.total}
              limit={LOG_PER_PAGE}
              onChange={setPage}
            />
          </div>
        )}
      </QueryState>
    </div>
  );
}
