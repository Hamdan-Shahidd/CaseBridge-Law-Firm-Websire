import type { CaseDocument } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { VERSIONS_PER_PAGE, useVersions } from '../api/documents';
import { DocumentFacts } from './DocumentFacts';
import { DownloadButton } from './DownloadButton';

function Versions({ document }: { document: CaseDocument }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const versions = useVersions(document.caseId, document.id, page);

  return (
    <QueryState
      query={versions}
      loadingLabel={t('cases.documents.loading')}
      errorMessage={t('cases.documents.loadFailed')}
    >
      {(data) => (
        <div className="flex flex-col gap-4">
          <ol className="flex flex-col gap-3">
            {data.items.map((version) => (
              <li key={version.id} className="flex flex-col gap-2 rounded-lg border p-3">
                <p className="type-body wrap-anywhere" dir="auto">
                  {version.fileName}
                </p>
                <DocumentFacts document={version} />
                <DownloadButton
                  document={version}
                  name={t('cases.documents.downloadVersion', { version: version.version })}
                />
              </li>
            ))}
          </ol>
          <Pagination
            page={data.page}
            total={data.total}
            limit={VERSIONS_PER_PAGE}
            onChange={setPage}
          />
        </div>
      )}
    </QueryState>
  );
}

export function VersionsDialog({ document }: { document: CaseDocument }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          aria-label={t('cases.documents.versionsOf', { name: document.fileName })}
        >
          {t('cases.documents.versions')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('cases.documents.versions')}</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            <bdi>{document.fileName}</bdi>
          </DialogDescription>
        </DialogHeader>
        <Versions document={document} />
      </DialogContent>
    </Dialog>
  );
}
