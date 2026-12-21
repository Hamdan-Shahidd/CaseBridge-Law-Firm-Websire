import { MAX_WHATSAPP_TEXT } from '@casebridge/shared';
import { Paperclip, X } from 'lucide-react';
import { useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useApiErrorMessage } from '@/components/form/errors';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { useSendWhatsapp } from '../api/whatsapp';

/** The upload limit and the kinds the server accepts (it checks the real file, not the name). */
const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.docx';

interface Props {
  /** Reply in this conversation, or start one with this number (when `phone` is given). */
  conversationId?: string;
  phone?: string;
  disabled?: boolean;
  onSent?: (conversationId: string) => void;
}

/** Text with an optional file. A failed send is kept in the history, so this only reports it. */
export function Composer({ conversationId, phone, disabled, onSent }: Props) {
  const { t } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const send = useSendWhatsapp();
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const textId = useId();

  const canSend = !disabled && !send.isPending && (text.trim() !== '' || file !== null);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSend) return;
    send.mutate(
      {
        ...(conversationId ? { conversationId } : { phone: phone ?? '' }),
        text: text.trim(),
        file,
      },
      {
        onSuccess: ({ conversation, message }) => {
          setText('');
          setFile(null);
          if (fileInput.current) fileInput.current.value = '';
          if (message.status === 'failed') {
            toast.error(t('whatsapp.notSent', { reason: message.error ?? '' }));
          } else {
            toast.success(t('whatsapp.sentToast'));
          }
          onSent?.(conversation.id);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2" noValidate>
      <label htmlFor={textId} className="sr-only">
        {t('whatsapp.message')}
      </label>
      <Textarea
        id={textId}
        value={text}
        maxLength={MAX_WHATSAPP_TEXT}
        rows={2}
        dir="auto"
        placeholder={t('whatsapp.message')}
        disabled={send.isPending}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) submit(event);
        }}
      />
      {file && (
        <p className="flex items-center gap-2 text-sm">
          <Paperclip className="size-4 shrink-0" aria-hidden />
          <bdi className="truncate">{file.name}</bdi>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('whatsapp.removeFile')}
            onClick={() => {
              setFile(null);
              if (fileInput.current) fileInput.current.value = '';
            }}
          >
            <X />
          </Button>
        </p>
      )}
      {fileError && (
        <p role="alert" className="text-sm text-destructive">
          {t('whatsapp.fileTooLarge')}
        </p>
      )}
      <div className="flex items-center gap-2">
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-label={t('whatsapp.attach')}
          onChange={(event) => {
            const chosen = event.target.files?.[0] ?? null;
            setFileError(Boolean(chosen && chosen.size > MAX_BYTES));
            setFile(chosen && chosen.size <= MAX_BYTES ? chosen : null);
          }}
        />
        <Button
          type="button"
          variant="outline"
          disabled={send.isPending}
          onClick={() => fileInput.current?.click()}
        >
          <Paperclip aria-hidden />
          {t('whatsapp.attach')}
        </Button>
        <Button type="submit" className="ms-auto" disabled={!canSend}>
          {send.isPending && <Spinner />}
          {send.isPending ? t('whatsapp.sending') : t('whatsapp.send')}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{t('whatsapp.attachHint')}</p>
    </form>
  );
}
