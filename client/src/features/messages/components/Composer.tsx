import { MAX_ATTACHMENTS, MAX_MESSAGE_LENGTH } from '@casebridge/shared';
import { Paperclip, X } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiErrorMessage } from '@/components/form/errors';
import { UploadProgress } from '@/components/form/UploadProgress';
import { useUpload, wasCancelled } from '@/components/form/useUpload';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { ACCEPT, checkFile, formatSize } from '@/features/cases/files';
import { useSendMessage } from '../api/messages';

/** Writing a message, with files. What was typed stays if sending fails. */
export function Composer({ caseId, viewer }: { caseId: string; viewer: 'client' | 'firm' }) {
  const { t, i18n } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const send = useSendMessage(caseId);
  const upload = useUpload();
  const picker = useRef<HTMLInputElement>(null);
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  function attach(chosen: File[]) {
    setProblem(null);
    const good: File[] = [];
    for (const file of chosen) {
      const found = checkFile(file);
      if (!found) good.push(file);
      else {
        const text = t(`cases.documents.problem.${found}`);
        setProblem(t('messages.fileProblem', { name: file.name, problem: text }));
      }
    }
    const next = [...files, ...good];
    if (next.length > MAX_ATTACHMENTS) setProblem(t('messages.tooMany'));
    setFiles(next.slice(0, MAX_ATTACHMENTS));
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (send.isPending) return;
    if (!body.trim() && files.length === 0) {
      setProblem(t('messages.nothing'));
      return;
    }
    setProblem(null);
    setDone(false);
    const tracking = files.length > 0 ? upload.start(files.map((f) => f.name).join(', ')) : {};
    send
      .mutateAsync({ body: body.trim(), files, ...tracking })
      .then(() => {
        setBody('');
        setFiles([]);
        setDone(true);
      })
      .catch((error: unknown) => {
        if (!wasCancelled(error)) setProblem(errorMessage(error));
      })
      .finally(upload.finish);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
      <Field>
        <FieldLabel htmlFor="message-body">{t('messages.label')}</FieldLabel>
        <Textarea
          id="message-body"
          rows={3}
          dir="auto"
          maxLength={MAX_MESSAGE_LENGTH}
          value={body}
          aria-describedby="message-hint"
          onChange={(event) => setBody(event.target.value)}
        />
        <FieldDescription id="message-hint">
          {t(viewer === 'client' ? 'messages.clientHint' : 'messages.teamHint')}
        </FieldDescription>
      </Field>

      {files.length > 0 && (
        <ul aria-label={t('messages.chosen')} className="flex flex-col gap-2">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${index}`}
              className="flex items-center gap-2 rounded-lg border bg-card ps-3"
            >
              <span className="min-w-0 flex-1 py-2 type-small wrap-anywhere">
                <bdi>{file.name}</bdi> ({formatSize(file.size, i18n.language)})
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                disabled={send.isPending}
                aria-label={t('messages.removeNamed', { name: file.name })}
                onClick={() => setFiles(files.filter((_, at) => at !== index))}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {/* The message appearing above is the sign for the eye; this says it aloud. */}
      <p role="status" className="sr-only">
        {done && t('messages.sent')}
      </p>
      {upload.sending && <UploadProgress {...upload.sending} onCancel={upload.cancel} />}
      {problem && (
        <p role="alert" className="type-small text-destructive">
          {problem}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" className="min-w-32" disabled={send.isPending}>
          {send.isPending && <Spinner />}
          {t(send.isPending ? 'messages.sending' : 'messages.send')}
        </Button>
        <Button
          type="button"
          size="lg"
          variant="outline"
          disabled={send.isPending || files.length >= MAX_ATTACHMENTS}
          aria-describedby="attach-hint"
          onClick={() => picker.current?.click()}
        >
          <Paperclip aria-hidden="true" />
          {t('messages.attach')}
        </Button>
        <input
          ref={picker}
          type="file"
          multiple
          accept={ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="message-files"
          onChange={(event) => {
            const chosen = [...(event.target.files ?? [])];
            event.target.value = '';
            attach(chosen);
          }}
        />
        <p id="attach-hint" className="type-caption text-muted-foreground">
          {t('messages.attachHint')}
        </p>
      </div>
    </form>
  );
}
