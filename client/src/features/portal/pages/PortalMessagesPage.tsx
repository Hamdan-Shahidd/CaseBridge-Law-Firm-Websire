import { useTranslation } from 'react-i18next';
import { Thread } from '@/features/messages/components/Thread';
import { PortalCaseLayout } from './PortalCaseLayout';

export function PortalMessagesPage() {
  const { t } = useTranslation();

  return (
    <PortalCaseLayout back="case" title={t('portal.messages')}>
      {(detail) => (
        <div className="flex flex-col gap-4">
          <header>
            <h1 className="type-title">{t('portal.messages')}</h1>
            <p className="text-muted-foreground" dir="auto">
              {t('portal.team', { names: detail.case.lawyers.filter(Boolean).join(', ') })}
            </p>
          </header>
          <Thread caseId={detail.case.id} viewer="client" />
        </div>
      )}
    </PortalCaseLayout>
  );
}
