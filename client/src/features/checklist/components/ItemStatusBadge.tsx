import type { ChecklistItemStatus } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';

/** What asks for action stands out, and it differs between the two sides. */
const VARIANTS = {
  client: { requested: 'warning', submitted: 'info', accepted: 'success', rejected: 'destructive' },
  firm: {
    requested: 'outline',
    submitted: 'warning',
    accepted: 'success',
    rejected: 'destructive',
  },
} as const;

export function ItemStatusBadge({
  status,
  viewer,
}: {
  status: ChecklistItemStatus;
  viewer: 'client' | 'firm';
}) {
  const { t } = useTranslation();
  const key = viewer === 'client' ? 'checklist.status' : 'checklist.teamStatus';
  return <Badge variant={VARIANTS[viewer][status]}>{t(`${key}.${status}`)}</Badge>;
}
