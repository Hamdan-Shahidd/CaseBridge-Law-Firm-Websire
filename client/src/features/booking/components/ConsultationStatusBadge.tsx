import type { Consultation } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';

export function ConsultationStatusBadge({ consultation }: { consultation: Consultation }) {
  const { t } = useTranslation();
  const confirmed = consultation.status === 'confirmed';
  const key = confirmed
    ? 'confirmed'
    : consultation.cancelledBy === 'firm'
      ? 'cancelledByFirm'
      : 'cancelled';

  return (
    <Badge variant={confirmed ? 'success' : 'outline'}>{t(`consultations.status.${key}`)}</Badge>
  );
}
