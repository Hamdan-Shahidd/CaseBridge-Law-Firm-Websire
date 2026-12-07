import { can, type CaseDetail } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { useAuth } from '@/features/auth/auth-context';
import { BILLING_PAGE_SIZE, useCaseInvoices } from '../api/billing';
import { AgreementSection } from './AgreementSection';
import { InvoiceTable } from './InvoiceTable';
import { NewInvoiceDialog } from './NewInvoiceDialog';
import { TimeSection } from './TimeSection';

function Invoices({ record, editable }: { record: CaseDetail; editable: boolean }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const invoices = useCaseInvoices(record.id, page);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="type-heading">{t('billing.invoices')}</h2>
      {editable && <NewInvoiceDialog record={record} />}
      <QueryState
        query={invoices}
        loadingLabel={t('billing.loading')}
        errorMessage={t('billing.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('billing.invoicesEmptyTitle'),
          description: t('billing.invoicesEmpty'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <InvoiceTable invoices={data.items} />
            <Pagination
              page={data.page}
              total={data.total}
              limit={BILLING_PAGE_SIZE}
              onChange={setPage}
            />
          </div>
        )}
      </QueryState>
    </section>
  );
}

export function BillingTab({ record }: { record: CaseDetail }) {
  const auth = useAuth();
  const editable =
    record.isActive && auth.status === 'authenticated' && can(auth.user.role, 'billing.write');

  return (
    <div className="flex flex-col gap-10">
      <AgreementSection caseId={record.id} editable={editable} />
      <TimeSection caseId={record.id} editable={editable} />
      <Invoices record={record} editable={editable} />
    </div>
  );
}
