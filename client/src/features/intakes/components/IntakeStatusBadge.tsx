import type { IntakeStatus } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';

const VARIANTS = {
  draft: 'outline',
  checked: 'warning',
  cleared: 'success',
  conflict: 'destructive',
  opened: 'info',
} as const;

export function IntakeStatusBadge({ status }: { status: IntakeStatus }) {
  const { t } = useTranslation();
  return <Badge variant={VARIANTS[status]}>{t(`intakes.status.${status}`)}</Badge>;
}
