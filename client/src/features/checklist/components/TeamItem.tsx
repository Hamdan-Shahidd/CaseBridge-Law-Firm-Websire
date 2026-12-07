import type { DocumentRequest, ReviewChecklistItem } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useApiErrorMessage } from '@/components/form/errors';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { useDownload } from '@/features/cases/api/documents';
import { ConfirmButton } from '@/features/cases/components/ConfirmButton';
import { formatSize } from '@/features/cases/files';
import { ReasonForm } from '@/features/hearings/components/ReasonForm';
import { formatDateTime } from '@/lib/dates';
import { useReviewItem } from '../api/checklist';
import { ItemStatusBadge } from './ItemStatusBadge';

type Item = DocumentRequest['items'][number];

const DONE = {
  accept: 'checklist.wasAccepted',
  reject: 'checklist.wasRejected',
  withdraw: 'checklist.wasWithdrawn',
} as const;

/** One requested document as the firm sees it, with what may be done about it now. */
export function TeamItem({
  caseId,
  requestId,
  item,
  editable,
}: {
  caseId: string;
  requestId: string;
  item: Item;
  editable: boolean;
}) {
  const { t, i18n } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const download = useDownload();
  const review = useReviewItem(caseId);
  const [rejecting, setRejecting] = useState(false);
  const { file, label, status } = item;

  const decide = (choice: ReviewChecklistItem) =>
    review.mutate(
      { requestId, itemId: item.id, review: choice },
      {
        onSuccess: () => {
          setRejecting(false);
          toast.success(t(DONE[choice.action]));
        },
        // The dialog shows its own errors beside the reason.
        onError: (error) => {
          if (choice.action !== 'reject') toast.error(errorMessage(error));
        },
      },
    );

  return (
    <li className="flex flex-col gap-2 p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 type-body font-semibold wrap-anywhere" dir="auto">
          {label}
        </h3>
        <ItemStatusBadge status={status} viewer="firm" />
      </div>
      {file && (
        <p className="type-small text-muted-foreground wrap-anywhere">
          <bdi>{file.fileName}</bdi> ({formatSize(file.size, i18n.language)}).{' '}
          {item.submittedAt &&
            t('checklist.received', { date: formatDateTime(item.submittedAt, i18n.language) })}
        </p>
      )}
      {!file && item.submittedAt && (
        <p className="type-small text-destructive">{t('checklist.noFile')}</p>
      )}
      {status === 'rejected' && item.rejectReason && (
        <p className="type-small" dir="auto">
          {item.rejectReason}
        </p>
      )}
      {item.reviewedByName && (
        <p className="type-caption text-muted-foreground">
          {t('checklist.checkedBy', { name: item.reviewedByName })}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {editable && status === 'submitted' && file && (
          <Button
            size="sm"
            aria-label={t('checklist.acceptNamed', { item: label })}
            disabled={review.isPending}
            onClick={() => decide({ action: 'accept', documentId: file.documentId })}
          >
            {t('checklist.accept')}
          </Button>
        )}
        {editable && (status === 'submitted' || status === 'accepted') && (
          <Dialog
            open={rejecting}
            onOpenChange={(open) => {
              review.reset();
              setRejecting(open);
            }}
          >
            <DialogTrigger asChild>
              <Button
                size="sm"
                variant="outline"
                aria-label={t('checklist.rejectNamed', { item: label })}
              >
                {t('checklist.reject')}
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[90dvh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>{t('checklist.rejectTitle', { item: label })}</DialogTitle>
                <DialogDescription>{t('checklist.rejectBody')}</DialogDescription>
              </DialogHeader>
              <ReasonForm
                label={t('checklist.reason')}
                maxLength={500}
                submit={t('checklist.reject')}
                pending={review.isPending}
                error={review.error}
                onSubmit={(reason) =>
                  decide({ action: 'reject', documentId: file?.documentId ?? null, reason })
                }
              />
            </DialogContent>
          </Dialog>
        )}
        {file && (
          <Button
            size="sm"
            variant="secondary"
            aria-label={t('checklist.downloadNamed', { name: file.fileName })}
            disabled={download.isPending}
            onClick={() =>
              download.mutate(file.documentId, {
                onError: (error) => toast.error(errorMessage(error)),
              })
            }
          >
            {download.isPending && <Spinner />}
            {t('cases.documents.download')}
          </Button>
        )}
        {editable && (
          <ConfirmButton
            size="sm"
            label={t('checklist.withdraw')}
            name={t('checklist.withdrawNamed', { item: label })}
            title={t('checklist.withdrawTitle', { item: label })}
            body={t('checklist.withdrawBody')}
            confirm={t('checklist.withdraw')}
            disabled={review.isPending}
            onConfirm={() => decide({ action: 'withdraw' })}
          />
        )}
      </div>
    </li>
  );
}
