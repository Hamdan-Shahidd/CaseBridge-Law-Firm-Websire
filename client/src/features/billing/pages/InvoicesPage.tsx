import { INVOICE_STATUSES, type InvoiceStatus } from '@casebridge/shared';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/content/PageHeader';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { Field, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { usePageMeta } from '@/lib/seo';
import { BILLING_PAGE_SIZE, useAllInvoices } from '../api/billing';
import { InvoiceTable } from '../components/InvoiceTable';

export function InvoicesPage() {
  const { t } = useTranslation();
  const [filters, setFilters] = useState<{ page: number; status: InvoiceStatus | '' }>({
    page: 1,
    status: '',
  });
  const invoices = useAllInvoices(filters);
  const statusId = useId();
  usePageMeta({ title: t('billing.title'), description: t('billing.lead'), noIndex: true });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('billing.title')} lead={t('billing.lead')} />
      <Field className="max-w-60">
        <FieldLabel htmlFor={statusId}>{t('billing.statusFilter')}</FieldLabel>
        <NativeSelect
          id={statusId}
          className="w-full"
          value={filters.status}
          onChange={(event) =>
            setFilters({ page: 1, status: event.target.value as InvoiceStatus | '' })
          }
        >
          <NativeSelectOption value="">{t('billing.all')}</NativeSelectOption>
          {INVOICE_STATUSES.map((status) => (
            <NativeSelectOption key={status} value={status}>
              {t(`billing.statuses.${status}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <QueryState
        query={invoices}
        loadingLabel={t('billing.loading')}
        errorMessage={t('billing.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('billing.emptyTitle'),
          description: t('billing.empty'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <InvoiceTable invoices={data.items} showCase />
            <Pagination
              page={data.page}
              total={data.total}
              limit={BILLING_PAGE_SIZE}
              onChange={(page) => setFilters({ ...filters, page })}
            />
          </div>
        )}
      </QueryState>
    </div>
  );
}
