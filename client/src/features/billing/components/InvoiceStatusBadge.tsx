import type { Invoice } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';

const VARIANTS = {
  draft: 'outline',
  issued: 'warning',
  paid: 'success',
  refunded: 'info',
  void: 'outline',
} as const;

export function InvoiceStatusBadge({ invoice }: { invoice: Invoice }) {
  const { t } = useTranslation();
  return (
    <span className="flex flex-wrap gap-1">
      <Badge variant={VARIANTS[invoice.status]}>{t(`billing.statuses.${invoice.status}`)}</Badge>
      {invoice.overdue && <Badge variant="signal">{t('billing.overdue')}</Badge>}
    </span>
  );
}
