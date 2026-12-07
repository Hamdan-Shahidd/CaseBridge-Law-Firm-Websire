import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '@/components/data/QueryState';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useMarkRead, useMessages } from '../api/messages';
import { Composer } from './Composer';
import { MessageItem } from './MessageItem';

/** A case's messages, oldest at the top as in any chat, with the box to write below. */
export function Thread({
  caseId,
  viewer,
  readOnly = false,
}: {
  caseId: string;
  viewer: 'client' | 'firm';
  /** A deactivated case can be read, by an Admin, but not written to. */
  readOnly?: boolean;
}) {
  const { t } = useTranslation();
  const messages = useMessages(caseId);
  const { mutate: markRead } = useMarkRead(caseId);
  const end = useRef<HTMLDivElement>(null);

  // Newest first across pages; a message that moved to the next page is shown once.
  const loaded = messages.data?.pages.flatMap((page) => page.items) ?? [];
  const ordered = [...new Map(loaded.map((message) => [message.id, message])).values()].reverse();
  const latest = ordered.at(-1)?.id;
  const unread = ordered.filter((message) => message.unread).at(-1)?.id;

  useEffect(() => {
    if (unread) markRead();
  }, [unread, markRead]);

  // When the newest message appears or changes (not when older ones load), show it along with
  // the box to write in. On a short thread both are on screen already and nothing moves.
  useEffect(() => {
    if (latest) end.current?.scrollIntoView?.({ block: 'nearest' });
  }, [latest]);

  return (
    <div className="flex flex-col gap-5">
      <QueryState
        query={messages}
        loadingLabel={t('messages.loading')}
        errorMessage={t('messages.loadFailed')}
        empty={{
          when: () => ordered.length === 0,
          title: t('messages.emptyTitle'),
          description: t(viewer === 'client' ? 'messages.emptyClient' : 'messages.emptyTeam'),
        }}
      >
        {() => (
          <div className="flex flex-col gap-3">
            {messages.hasNextPage && (
              <Button
                variant="outline"
                className="h-11 self-center"
                disabled={messages.isFetchingNextPage}
                onClick={() => void messages.fetchNextPage()}
              >
                {messages.isFetchingNextPage && <Spinner />}
                {t('messages.earlier')}
              </Button>
            )}
            <ol className="flex flex-col gap-3">
              {ordered.map((message) => (
                <MessageItem key={message.id} message={message} />
              ))}
            </ol>
          </div>
        )}
      </QueryState>
      {!readOnly && <Composer caseId={caseId} viewer={viewer} />}
      <div ref={end} />
    </div>
  );
}
