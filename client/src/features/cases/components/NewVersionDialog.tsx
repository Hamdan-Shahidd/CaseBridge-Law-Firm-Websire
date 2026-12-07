import type { CaseDocument } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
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
import { useAddVersion } from '../api/documents';
import { FileField } from './FileField';
import { useFileChoice } from './useFileChoice';

function VersionForm({ document, done }: { document: CaseDocument; done: () => void }) {
  const { t } = useTranslation();
  const add = useAddVersion(document.caseId);
  const choice = useFileChoice();

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const file = choice.take();
        if (!file) return;
        add.mutate(
          { id: document.id, file },
          {
            onSuccess: () => {
              toast.success(t('cases.documents.versionAdded'));
              done();
            },
          },
        );
      }}
    >
      <FileField problem={choice.problem} onChange={choice.choose} />
      <ApiErrorAlert error={add.error} />
      <Button type="submit" size="lg" disabled={add.isPending} className="self-start">
        {add.isPending && <Spinner />}
        {add.isPending ? t('cases.documents.uploading') : t('cases.documents.upload')}
      </Button>
    </form>
  );
}

export function NewVersionDialog({ document }: { document: CaseDocument }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          aria-label={t('cases.documents.newVersionOf', { name: document.fileName })}
        >
          {t('cases.documents.newVersion')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('cases.documents.newVersion')}</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            {t(
              document.visibility === 'client'
                ? 'cases.documents.newVersionShared'
                : 'cases.documents.newVersionInternal',
              { name: document.fileName },
            )}
          </DialogDescription>
        </DialogHeader>
        <VersionForm document={document} done={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
