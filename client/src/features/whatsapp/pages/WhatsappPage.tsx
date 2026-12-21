import { can } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/content/PageHeader';
import { useAuth } from '@/features/auth/auth-context';
import { usePageMeta } from '@/lib/seo';
import { useConversations, useWhatsappStatus } from '../api/whatsapp';
import { ChatThread } from '../components/ChatThread';
import { ConnectionCard } from '../components/ConnectionCard';
import { ConversationList } from '../components/ConversationList';
import { NewMessage } from '../components/NewMessage';

/** The firm's WhatsApp: link the number, then read and answer messages. For Staff and Admins. */
export function WhatsappPage() {
  const { t } = useTranslation();
  const auth = useAuth();
  const status = useWhatsappStatus();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const all = useConversations('');
  usePageMeta({ title: t('whatsapp.title'), description: t('whatsapp.lead'), noIndex: true });

  const mayManage = auth.status === 'authenticated' && can(auth.user.role, 'whatsapp.manage');
  const working = status.data?.status === 'WORKING';
  // The open conversation as the list last saw it, so unread counts and last messages stay current.
  const current = all.data?.items.find((item) => item.id === selectedId) ?? null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('whatsapp.title')} lead={t('whatsapp.lead')} />
      <ConnectionCard />
      {status.data?.status !== 'NOT_CONFIGURED' && (
        <div className="grid gap-4 md:grid-cols-[minmax(16rem,22rem)_1fr]">
          <div className={current ? 'hidden md:flex md:flex-col md:gap-3' : 'flex flex-col gap-3'}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="type-subheading">{t('whatsapp.conversations')}</h2>
              <NewMessage disabled={!working} onSent={setSelectedId} />
            </div>
            {!working && !mayManage && (
              <p className="text-sm text-muted-foreground">{t('whatsapp.connectToSend')}</p>
            )}
            <ConversationList
              selectedId={current?.id ?? null}
              onSelect={(conversation) => setSelectedId(conversation.id)}
            />
          </div>
          <div
            className={
              current
                ? 'flex min-h-96 flex-col rounded-md border p-3'
                : 'hidden md:flex md:min-h-96 md:items-center md:justify-center md:rounded-md md:border md:p-3'
            }
          >
            {current ? (
              <ChatThread
                conversation={current}
                canSend={working}
                onBack={() => setSelectedId(null)}
              />
            ) : (
              <p className="text-sm text-muted-foreground">{t('whatsapp.choose')}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
