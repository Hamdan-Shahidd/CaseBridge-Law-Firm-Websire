import type { PortalDocumentRequest } from '@casebridge/shared';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiErrorMessage } from '@/components/form/errors';
import { UploadProgress } from '@/components/form/UploadProgress';
import { useUpload, wasCancelled } from '@/components/form/useUpload';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ACCEPT, checkFile, formatSize, type FileProblem } from '@/features/cases/files';
import { useSubmitItem } from '../api/checklist';
import { ItemStatusBadge } from './ItemStatusBadge';

type Item = PortalDocumentRequest['items'][number];

const ACTIONS = {
  requested: { label: 'checklist.choose', named: 'checklist.chooseFor', variant: 'default' },
  rejected: { label: 'checklist.sendAgain', named: 'checklist.sendAgainFor', variant: 'default' },
  // Nothing is needed while a file is being checked, so replacing it stays quiet.
  submitted: { label: 'checklist.replace', named: 'checklist.replaceFor', variant: 'link' },
} as const;

/**
 * One thing the firm has asked for. Choosing a file sends it at once: on a phone, a second
 * "upload" button is one more thing to miss, and a wrong file can be replaced.
 */
export function PortalItem({
  caseId,
  requestId,
  item,
}: {
  caseId: string;
  requestId: string;
  item: Item;
}) {
  const { t, i18n } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const submit = useSubmitItem(caseId);
  const upload = useUpload();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<FileProblem | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const action = item.status === 'accepted' ? null : ACTIONS[item.status];

  function send(file: File) {
    const found = checkFile(file);
    setProblem(found);
    setFailure(null);
    setDone(false);
    if (found) return;
    const tracking = upload.start(file.name);
    submit
      .mutateAsync({ requestId, itemId: item.id, file, ...tracking })
      .then(() => setDone(true))
      .catch((error: unknown) => {
        if (!wasCancelled(error)) setFailure(errorMessage(error));
      })
      .finally(upload.finish);
  }

  return (
    <li className="flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 type-body font-semibold wrap-anywhere" dir="auto">
          {item.label}
        </h3>
        <ItemStatusBadge status={item.status} viewer="client" />
      </div>

      {item.status === 'rejected' && item.rejectReason && (
        <Alert variant="destructive" role="note">
          <AlertTitle>{t('checklist.whySentBack')}</AlertTitle>
          <AlertDescription dir="auto">{item.rejectReason}</AlertDescription>
        </Alert>
      )}

      {item.file && !upload.sending && (
        <p className="type-small text-muted-foreground wrap-anywhere">
          <bdi>{item.file.fileName}</bdi>{' '}
          <span className="whitespace-nowrap">({formatSize(item.file.size, i18n.language)})</span>
        </p>
      )}

      {upload.sending ? (
        <UploadProgress {...upload.sending} onCancel={upload.cancel} />
      ) : (
        action && (
          <Button
            type="button"
            size="lg"
            variant={action.variant}
            className={
              item.status === 'submitted' ? 'self-start px-0' : 'w-full sm:w-auto sm:self-start'
            }
            aria-label={t(action.named, { item: item.label })}
            onClick={() => input.current?.click()}
          >
            {t(action.label)}
          </Button>
        )
      )}
      {/* The button above is the control; this only opens the device's file chooser. */}
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-testid={`file-${item.id}`}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Emptied so that choosing the same file again still counts as a choice.
          event.target.value = '';
          if (file) send(file);
        }}
      />

      <p role="status" className="sr-only">
        {done && t('checklist.sent', { item: item.label })}
      </p>

      {(problem || failure) && (
        <p role="alert" className="type-small text-destructive">
          {problem ? t(`cases.documents.problem.${problem}`) : failure}
        </p>
      )}
    </li>
  );
}
