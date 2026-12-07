import type { Message } from '@casebridge/shared';
import { Paperclip } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useApiErrorMessage } from '@/components/form/errors';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatSize } from '@/features/cases/files';
import { formatDateTime } from '@/lib/dates';
import { useDownloadAttachment } from '../api/messages';

export function MessageItem({ message }: { message: Message }) {
  const { t, i18n } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const download = useDownloadAttachment();

  return (
    <li
      className={`flex max-w-[85%] flex-col gap-2 rounded-xl border p-3 ${
        message.mine ? 'self-end bg-accent text-accent-foreground' : 'self-start bg-card'
      }`}
    >
      <p className="flex flex-wrap items-center gap-x-2 type-caption">
        <bdi className="font-semibold">{message.mine ? t('messages.you') : message.senderName}</bdi>
        <span>{formatDateTime(message.createdAt, i18n.language)}</span>
        {message.unread && <Badge variant="info">{t('messages.new')}</Badge>}
      </p>
      {message.body && (
        <p className="type-body whitespace-pre-line wrap-anywhere" dir="auto">
          {message.body}
        </p>
      )}
      {message.attachments.map((file) => (
        <Button
          key={file.id}
          variant="outline"
          className="h-auto min-h-11 justify-start py-2 text-start whitespace-normal"
          aria-label={t('messages.downloadNamed', { name: file.fileName })}
          disabled={download.isPending}
          onClick={() =>
            download.mutate(
              { messageId: message.id, attachmentId: file.id },
              { onError: (error) => toast.error(errorMessage(error)) },
            )
          }
        >
          <Paperclip aria-hidden="true" />
          <span className="min-w-0 wrap-anywhere">
            <bdi>{file.fileName}</bdi> ({formatSize(file.size, i18n.language)})
          </span>
        </Button>
      ))}
    </li>
  );
}
