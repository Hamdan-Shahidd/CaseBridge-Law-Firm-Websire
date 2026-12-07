import { DOCUMENT_FOLDERS, type DocumentFolder } from '@casebridge/shared';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { useUploadDocument } from '../api/documents';
import { FileField } from './FileField';
import { useFileChoice } from './useFileChoice';

function UploadForm({ caseId, done }: { caseId: string; done: () => void }) {
  const { t } = useTranslation();
  const upload = useUploadDocument(caseId);
  const choice = useFileChoice();
  const folderId = useId();
  const sharedId = useId();
  const [folder, setFolder] = useState<DocumentFolder>('pleadings');
  const [shared, setShared] = useState(false);

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const file = choice.take();
        if (!file) return;
        upload.mutate(
          { file, folder, visibility: shared ? 'client' : 'internal' },
          {
            onSuccess: () => {
              toast.success(t('cases.documents.uploaded'));
              done();
            },
          },
        );
      }}
    >
      <FileField problem={choice.problem} onChange={choice.choose} />
      <Field>
        <FieldLabel htmlFor={folderId}>{t('cases.documents.folder')}</FieldLabel>
        <NativeSelect
          id={folderId}
          className="w-full"
          value={folder}
          onChange={(event) => setFolder(event.target.value as DocumentFolder)}
        >
          {DOCUMENT_FOLDERS.map((option) => (
            <NativeSelectOption key={option} value={option}>
              {t(`cases.documents.folders.${option}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <Field orientation="horizontal">
        <Checkbox
          id={sharedId}
          checked={shared}
          onCheckedChange={(checked) => setShared(checked === true)}
        />
        <FieldLabel htmlFor={sharedId}>{t('cases.documents.showToClient')}</FieldLabel>
      </Field>
      <FieldDescription>{t('cases.documents.showToClientHint')}</FieldDescription>
      <ApiErrorAlert error={upload.error} />
      <Button type="submit" size="lg" disabled={upload.isPending} className="self-start">
        {upload.isPending && <Spinner />}
        {upload.isPending ? t('cases.documents.uploading') : t('cases.documents.upload')}
      </Button>
    </form>
  );
}

export function UploadDialog({ caseId }: { caseId: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="self-start">{t('cases.documents.add')}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('cases.documents.add')}</DialogTitle>
          <DialogDescription>{t('cases.documents.addHint')}</DialogDescription>
        </DialogHeader>
        <UploadForm caseId={caseId} done={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
