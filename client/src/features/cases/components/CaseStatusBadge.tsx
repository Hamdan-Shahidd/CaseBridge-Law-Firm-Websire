import type { CaseStatus } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';

const VARIANTS = { open: 'success', on_hold: 'warning', closed: 'outline' } as const;

export function CaseStatusBadge({ status }: { status: CaseStatus }) {
  const { t } = useTranslation();
  return <Badge variant={VARIANTS[status]}>{t(`cases.status.${status}`)}</Badge>;
}
