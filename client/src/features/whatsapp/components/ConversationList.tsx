import type { WhatsappConversation } from '@casebridge/shared';
import { Paperclip } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '@/components/data/QueryState';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { formatDateTime } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { useConversations } from '../api/whatsapp';

export function ConversationList({
  selectedId,
  onSelect,
}: {
  selectedId: string | null;
  onSelect: (conversation: WhatsappConversation) => void;
}) {
  const { t, i18n } = useTranslation();
  const [q, setQ] = useState('');
  const searchId = useId();
  const conversations = useConversations(q.trim());

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div>
        <label htmlFor={searchId} className="sr-only">
          {t('whatsapp.search')}
        </label>
        <Input
          id={searchId}
          type="search"
          value={q}
          placeholder={t('whatsapp.search')}
          autoComplete="off"
          onChange={(event) => setQ(event.target.value)}
        />
      </div>
      <QueryState
        query={conversations}
        loadingLabel={t('whatsapp.loadingConversations')}
        errorMessage={t('whatsapp.conversationsFailed')}
        empty={{
          when: (data) => data.items.length === 0,
          title: t('whatsapp.noConversations'),
          description: t('whatsapp.noConversationsLead'),
        }}
      >
        {(data) => (
          <ul
            className="flex flex-col divide-y rounded-md border"
            aria-label={t('whatsapp.conversations')}
          >
            {data.items.map((conversation) => (
              <li key={conversation.id}>
                <button
                  type="button"
                  aria-current={conversation.id === selectedId || undefined}
                  onClick={() => onSelect(conversation)}
                  className={cn(
                    'flex w-full flex-col gap-1 px-3 py-2.5 text-start hover:bg-muted/60 focus-visible:bg-muted',
                    conversation.id === selectedId && 'bg-muted',
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium" dir="auto">
                      {conversation.name ??
                        (conversation.phone
                          ? `+${conversation.phone}`
                          : t('whatsapp.unknownContact'))}
                    </span>
                    {conversation.unread > 0 && (
                      <Badge
                        variant="info"
                        aria-label={t('whatsapp.unread', { count: conversation.unread })}
                      >
                        {conversation.unread}
                      </Badge>
                    )}
                  </span>
                  <span
                    className="flex items-center gap-1 truncate text-sm text-muted-foreground"
                    dir="auto"
                  >
                    {conversation.lastDirection === 'out' && <span>{t('whatsapp.you')}:</span>}
                    {conversation.lastMessage ? (
                      <span className="truncate">{conversation.lastMessage}</span>
                    ) : (
                      <span className="flex items-center gap-1">
                        <Paperclip className="size-3.5" aria-hidden />
                        {t('whatsapp.attachment')}
                      </span>
                    )}
                  </span>
                  <time
                    dateTime={conversation.lastMessageAt}
                    className="text-xs text-muted-foreground"
                  >
                    {formatDateTime(conversation.lastMessageAt, i18n.language)}
                  </time>
                </button>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
    </div>
  );
}
