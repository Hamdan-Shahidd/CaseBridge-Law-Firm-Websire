import type { CaseDocument } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '@/lib/dates';
import { formatSize } from '../files';

/** Version, size, who uploaded it and when. */
export function DocumentFacts({ document }: { document: CaseDocument }) {
  const { t, i18n } = useTranslation();
  return (
    <p className="type-small text-muted-foreground">
      {t('cases.documents.version', { version: document.version })} ·{' '}
      <bdi>{formatSize(document.size, i18n.language)}</bdi> · <bdi>{document.uploadedByName}</bdi> ·{' '}
      {formatDateTime(document.createdAt, i18n.language)}
    </p>
  );
}
