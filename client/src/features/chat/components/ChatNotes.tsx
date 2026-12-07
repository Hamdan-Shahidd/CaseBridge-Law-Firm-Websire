import type { ChatSummary } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';

export function ChatNotes({ chat }: { chat: ChatSummary }) {
  const { t } = useTranslation();
  return (
    <span className="flex flex-wrap gap-1">
      {chat.flagged && <Badge variant="warning">{t('chats.flagged')}</Badge>}
      {chat.booked && <Badge variant="success">{t('chats.booked')}</Badge>}
      {chat.askedPerson && <Badge variant="info">{t('chats.asked')}</Badge>}
    </span>
  );
}
