import type { ChatTranscript } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { PageHeader } from '@/components/content/PageHeader';
import { QueryState } from '@/components/data/QueryState';
import { Badge } from '@/components/ui/badge';
import { formatDateTime } from '@/lib/dates';
import { usePageMeta } from '@/lib/seo';
import { useChat } from '../api/chat';
import { ChatNotes } from '../components/ChatNotes';

const TOOLS = ['get_open_slots', 'hold_slot', 'create_booking'] as const;

function Transcript({ chat }: { chat: ChatTranscript }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="flex max-w-prose flex-col gap-6">
      <ChatNotes chat={chat} />
      <section className="flex flex-col gap-3">
        <h2 className="type-heading">{t('chats.transcript')}</h2>
        <ol className="flex flex-col divide-y rounded-xl border bg-card">
          {chat.messages.map((message, index) => (
            <li key={index} className="flex flex-col gap-1 p-4">
              <p className="flex flex-wrap items-center gap-2 type-small text-muted-foreground">
                <span className="font-medium text-foreground">
                  {message.role === 'user' ? t('chat.you') : t('chat.assistant')}
                </span>
                <span>{formatDateTime(message.at, i18n.language)}</span>
                {message.guardrail && (
                  <Badge variant="warning">{t(`chats.guardrail.${message.guardrail}`)}</Badge>
                )}
              </p>
              <p className="type-body whitespace-pre-line wrap-anywhere" dir="auto">
                {message.text}
              </p>
              {message.slots.length > 0 && (
                <p className="type-small text-muted-foreground">
                  {t('chats.offered')}:{' '}
                  <bdi>
                    {message.slots.map((slot) => `${slot.label} (${slot.lawyerName})`).join('; ')}
                  </bdi>
                </p>
              )}
            </li>
          ))}
        </ol>
      </section>
      {chat.events.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="type-heading">{t('chats.tools')}</h2>
          <ul className="flex flex-col gap-1">
            {chat.events.map((event, index) => (
              <li key={index} className="flex flex-wrap items-center gap-2">
                <span>
                  {t(`chats.tool.${TOOLS.find((tool) => tool === event.tool) ?? 'other'}`)}
                </span>
                <Badge variant={event.ok ? 'success' : 'warning'}>
                  {event.ok ? t('chats.toolOk') : t('chats.toolFailed')}
                </Badge>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function ChatPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const chat = useChat(id);
  usePageMeta({ title: t('chats.detailTitle'), description: t('chats.lead'), noIndex: true });

  return (
    <div className="flex flex-col gap-6">
      <Link to="/app/chats" className="self-start text-primary underline underline-offset-4">
        {t('chats.back')}
      </Link>
      <PageHeader title={t('chats.detailTitle')} />
      <QueryState query={chat} loadingLabel={t('chats.loading')} errorMessage={t('chats.notFound')}>
        {(data) => <Transcript chat={data} />}
      </QueryState>
    </div>
  );
}
