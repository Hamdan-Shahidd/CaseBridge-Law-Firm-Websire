import type { HearingStatus } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';

const VARIANTS = { scheduled: 'info', held: 'success', cancelled: 'outline' } as const;

export function HearingStatusBadge({ status }: { status: HearingStatus }) {
  const { t } = useTranslation();
  return <Badge variant={VARIANTS[status]}>{t(`hearings.status.${status}`)}</Badge>;
}
