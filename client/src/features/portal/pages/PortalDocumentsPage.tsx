import { useTranslation } from 'react-i18next';
import { PortalChecklist } from '@/features/checklist/components/PortalChecklist';
import { SharedDocuments } from '../components/SharedDocuments';
import { PortalCaseLayout } from './PortalCaseLayout';

export function PortalDocumentsPage() {
  const { t } = useTranslation();

  return (
    <PortalCaseLayout back="case" title={t('portal.documents')}>
      {(detail) => (
        <div className="flex flex-col gap-10">
          <div className="flex flex-col gap-4">
            <header>
              <h1 className="type-title">{t('checklist.title')}</h1>
              <p className="text-muted-foreground" dir="auto">
                {detail.case.title}
              </p>
            </header>
            <PortalChecklist caseId={detail.case.id} />
          </div>
          <SharedDocuments documents={detail.documents} />
        </div>
      )}
    </PortalCaseLayout>
  );
}
