/**
 * The website assistant's panel. It stays mounted once opened, so closing it keeps the
 * conversation. Times are shown as buttons from the server's list, never read out of the text.
 */
import { CHAT_MESSAGE_MAX, type ChatSlot } from '@casebridge/shared';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useApiErrorMessage } from '@/components/form/errors';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { useChatSession } from '../api/chat';
import { AskPersonForm } from './AskPersonForm';
import { useConversation, type Conversation, type Entry } from './useConversation';

function Bubble({ entry }: { entry: Entry }) {
  const { t } = useTranslation();
  const mine = entry.role === 'user';
  return (
    <li className={cn('flex flex-col gap-1', mine ? 'items-end' : 'items-start')}>
      <span className="sr-only">{mine ? t('chat.you') : t('chat.assistant')}</span>
      <p
        dir="auto"
        className={cn(
          'type-body max-w-[85%] rounded-xl px-3 py-2 whitespace-pre-line wrap-anywhere',
          mine ? 'bg-primary text-primary-foreground' : 'border bg-card text-foreground',
        )}
      >
        {entry.text}
      </p>
      {entry.reply?.booking && (
        <Alert variant="success" role="status">
          <AlertDescription>
            {t('chat.booked', {
              when: entry.reply.booking.label,
              lawyer: entry.reply.booking.lawyerName,
            })}
          </AlertDescription>
        </Alert>
      )}
    </li>
  );
}

/** More than this on a phone would push the assistant's reply out of sight. */
const FIRST_TIMES = 6;

function Slots({
  slots,
  disabled,
  onPick,
}: {
  slots: ChatSlot[];
  disabled: boolean;
  onPick: (text: string) => void;
}) {
  const { t } = useTranslation();
  const headingId = useId();
  const [all, setAll] = useState(false);
  const shown = all ? slots : slots.slice(0, FIRST_TIMES);
  return (
    <div className="flex flex-col gap-2">
      <p id={headingId} className="type-small text-muted-foreground">
        {t('chat.slots')}
      </p>
      <ul aria-labelledby={headingId} className="flex flex-wrap gap-2">
        {shown.map((slot) => (
          <li key={slot.slotId}>
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              className="h-auto py-1.5 whitespace-normal"
              onClick={() => onPick(`${slot.label}, ${slot.lawyerName}`)}
            >
              <bdi>
                {slot.label} · {slot.lawyerName}
              </bdi>
            </Button>
          </li>
        ))}
      </ul>
      {shown.length < slots.length && (
        <Button type="button" variant="link" className="self-start" onClick={() => setAll(true)}>
          {t('chat.moreTimes')}
        </Button>
      )}
    </div>
  );
}

function Elsewhere({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 type-small">
      <Link to="/book" onClick={onClose} className="py-1 text-primary underline underline-offset-4">
        {t('chat.book')}
      </Link>
      <Link
        to="/contact"
        onClick={onClose}
        className="py-1 text-primary underline underline-offset-4"
      >
        {t('chat.contact')}
      </Link>
    </p>
  );
}

function ConversationView({
  sessionId,
  enabled,
  conversation,
  onClose,
}: {
  sessionId: string;
  enabled: boolean;
  conversation: Conversation;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const { send, entries, text, setText, view, setView, say } = conversation;
  const inputId = useId();
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // jsdom has no scrolling, so the method may be missing there.
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [entries.length, send.isPending]);

  if (view === 'ask') {
    return (
      <AskPersonForm
        sessionId={sessionId}
        onSent={() => setView('asked')}
        onBack={() => setView('chat')}
      />
    );
  }

  const latest = entries.at(-1);

  return (
    <>
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4">
        <ul role="log" aria-label={t('chat.messages')} className="flex flex-col gap-3">
          <Bubble
            entry={{ role: 'assistant', text: enabled ? t('chat.hello') : t('chat.offline') }}
          />
          {entries.map((entry, index) => (
            <Bubble key={index} entry={entry} />
          ))}
        </ul>
        {latest?.reply && latest.reply.slots.length > 0 && (
          <Slots
            key={entries.length}
            slots={latest.reply.slots}
            disabled={send.isPending}
            onPick={say}
          />
        )}
        {send.isPending && (
          <p role="status" className="flex items-center gap-2 type-small text-muted-foreground">
            <Spinner />
            {t('chat.sending')}
          </p>
        )}
        {view === 'asked' && (
          <Alert variant="success" role="status">
            <AlertDescription>{t('chat.asked')}</AlertDescription>
          </Alert>
        )}
        <div ref={end} />
      </div>
      <div className="flex flex-col gap-3 border-t p-4">
        {send.isError && (
          <Alert variant="destructive" role="alert">
            <AlertDescription>{errorMessage(send.error)}</AlertDescription>
          </Alert>
        )}
        {enabled && (
          <form
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              say(text);
            }}
          >
            <div className="flex flex-1 flex-col gap-1">
              <label htmlFor={inputId} className="type-small">
                {t('chat.input')}
              </label>
              <Input
                id={inputId}
                dir="auto"
                autoComplete="off"
                maxLength={CHAT_MESSAGE_MAX}
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
            </div>
            <Button type="submit" disabled={send.isPending || !text.trim()}>
              {t('chat.send')}
            </Button>
          </form>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={view === 'asked'}
            onClick={() => setView('ask')}
          >
            {t('chat.askPerson')}
          </Button>
          <Elsewhere onClose={onClose} />
        </div>
        <p className="type-caption text-muted-foreground">{t('chat.saved')}</p>
      </div>
    </>
  );
}

export function ChatPanel({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const session = useChatSession();
  const conversation = useConversation(session.data?.sessionId ?? '');
  const close = () => onOpenChange(false);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={i18n.dir() === 'rtl' ? 'left' : 'right'}
        className="data-[side=left]:w-full data-[side=right]:w-full "
      >
        <SheetHeader>
          <SheetTitle>{t('chat.title')}</SheetTitle>
          <SheetDescription>{t('chat.notice')}</SheetDescription>
        </SheetHeader>
        {session.isPending && (
          <p role="status" className="flex items-center gap-2 px-4">
            <Spinner />
            {t('chat.starting')}
          </p>
        )}
        {session.isError && (
          <div role="alert" className="flex flex-col items-start gap-3 px-4">
            <p>{t('chat.offline')}</p>
            <Button variant="outline" onClick={() => void session.refetch()}>
              {t('common.tryAgain')}
            </Button>
            <Elsewhere onClose={close} />
          </div>
        )}
        {session.data && (
          <ConversationView
            conversation={conversation}
            sessionId={session.data.sessionId}
            enabled={session.data.enabled}
            onClose={close}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
