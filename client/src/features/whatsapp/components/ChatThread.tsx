import type { WhatsappConversation, WhatsappMessage } from '@casebridge/shared';
import { ArrowLeft, Download } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { QueryState } from '@/components/data/QueryState';
import { useApiErrorMessage } from '@/components/form/errors';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/dates';
import { saveFile } from '@/lib/download';
import { cn } from '@/lib/utils';
import { fetchWhatsappFile, useWhatsappMessages } from '../api/whatsapp';
import { Composer } from './Composer';

function Bubble({ message }: { message: WhatsappMessage }) {
  const { t, i18n } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const outgoing = message.direction === 'out';

  return (
    <li className={cn('flex', outgoing ? 'justify-end' : 'justify-start')}>
      <div
        data-direction={message.direction}
        className={cn(
          'flex max-w-[85%] flex-col gap-1 rounded-lg px-3 py-2 text-sm',
          outgoing ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground',
        )}
      >
        <span className="sr-only">
          {t(outgoing ? 'whatsapp.sentLabel' : 'whatsapp.receivedLabel')}
        </span>
        {message.media && (
          <span className="flex items-center gap-2">
            <bdi className="truncate font-medium">
              {message.media.filename ?? t('whatsapp.attachment')}
            </bdi>
            {message.media.downloadable && (
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                className="text-foreground"
                aria-label={t('whatsapp.download')}
                onClick={() => {
                  void fetchWhatsappFile(message.id)
                    .then((file) => saveFile(file, message.media?.filename ?? 'file'))
                    .catch((error: unknown) => toast.error(errorMessage(error)));
                }}
              >
                <Download />
              </Button>
            )}
          </span>
        )}
        {message.body && (
          <p className="whitespace-pre-line wrap-anywhere" dir="auto">
            {message.body}
          </p>
        )}
        <span className="flex flex-wrap items-center gap-x-2 text-xs opacity-80">
          <time dateTime={message.timestamp}>
            {formatDateTime(message.timestamp, i18n.language)}
          </time>
          {outgoing && <span>{t(`whatsapp.messageStatus.${message.status}`)}</span>}
          {outgoing && message.sentByName && <bdi>{message.sentByName}</bdi>}
        </span>
        {message.status === 'failed' && message.error && (
          <span role="alert" className="text-xs font-medium" dir="auto">
            {message.error}
          </span>
        )}
      </div>
    </li>
  );
}

export function ChatThread({
  conversation,
  canSend,
  onBack,
}: {
  conversation: WhatsappConversation;
  canSend: boolean;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const messages = useWhatsappMessages(conversation.id);
  const end = useRef<HTMLLIElement>(null);
  const count = messages.data?.items.length ?? 0;

  // New messages bring the newest into view.
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [count, conversation.id]);

  return (
    <section
      aria-label={t('whatsapp.chatWith', { name: conversation.name ?? conversation.phone ?? '' })}
      className="flex min-h-0 flex-1 flex-col gap-3"
    >
      <header className="flex items-center gap-2 border-b pb-3">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="md:hidden"
          aria-label={t('whatsapp.back')}
          onClick={onBack}
        >
          <ArrowLeft className="rtl:rotate-180" />
        </Button>
        <div className="min-w-0">
          <h2 className="truncate font-medium" dir="auto">
            {conversation.name ?? conversation.phone ?? t('whatsapp.unknownContact')}
          </h2>
          {conversation.phone && (
            <p className="text-xs text-muted-foreground">
              <bdi dir="ltr">+{conversation.phone}</bdi>
            </p>
          )}
        </div>
      </header>
      <div
        className="min-h-64 flex-1 overflow-y-auto"
        tabIndex={0}
        aria-label={t('whatsapp.history')}
      >
        <QueryState
          query={messages}
          loadingLabel={t('whatsapp.loadingMessages')}
          errorMessage={t('whatsapp.messagesFailed')}
          empty={{
            when: (data) => data.items.length === 0,
            title: t('whatsapp.noMessages'),
            description: '',
          }}
        >
          {(data) => (
            <ol className="flex flex-col gap-2 pe-1">
              {[...data.items].reverse().map((message) => (
                <Bubble key={message.id} message={message} />
              ))}
              <li ref={end} aria-hidden />
            </ol>
          )}
        </QueryState>
      </div>
      {canSend ? (
        <Composer conversationId={conversation.id} />
      ) : (
        <p className="text-sm text-muted-foreground">{t('whatsapp.connectToSend')}</p>
      )}
    </section>
  );
}
