import type { DraftSummary } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';

export function DraftBadge({ draft }: { draft: DraftSummary }) {
  const { t } = useTranslation();
  return (
    <span className="flex flex-wrap gap-1">
      <Badge variant={draft.status === 'approved' ? 'success' : 'warning'}>
        {draft.status === 'approved' ? t('drafts.approved') : t('drafts.needsReview')}
      </Badge>
      {draft.shared && <Badge variant="info">{t('drafts.shared')}</Badge>}
    </span>
  );
}
