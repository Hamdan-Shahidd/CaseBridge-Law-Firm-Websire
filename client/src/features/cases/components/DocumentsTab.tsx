import { can, DOCUMENT_FOLDERS, type CaseDetail, type CaseDocument } from '@casebridge/shared';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { useApiErrorMessage } from '@/components/form/errors';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldLabel } from '@/components/ui/field';
import { useAuth } from '@/features/auth/auth-context';
import {
  DOCUMENTS_PER_PAGE,
  useDocuments,
  useRemoveDocument,
  useSetVisibility,
} from '../api/documents';
import { ConfirmButton } from './ConfirmButton';
import { DocumentFacts } from './DocumentFacts';
import { DownloadButton } from './DownloadButton';
import { NewVersionDialog } from './NewVersionDialog';
import { UploadDialog } from './UploadDialog';
import { VersionsDialog } from './VersionsDialog';

/** Showing to the client, and taking the document off the case. */
function Controls({ document }: { document: CaseDocument }) {
  const { t } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const visibility = useSetVisibility(document.caseId);
  const remove = useRemoveDocument(document.caseId);
  const id = useId();
  const onError = (error: unknown) => toast.error(errorMessage(error));
  const name = document.fileName;

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Field orientation="horizontal" className="w-auto">
        <Checkbox
          id={id}
          aria-label={t('cases.documents.showNamed', { name })}
          checked={document.visibility === 'client'}
          disabled={visibility.isPending}
          onCheckedChange={(checked) => {
            const shared = checked === true;
            visibility.mutate(
              { id: document.id, visibility: shared ? 'client' : 'internal' },
              {
                onSuccess: () =>
                  toast.success(
                    t(shared ? 'cases.documents.nowShared' : 'cases.documents.nowInternal'),
                  ),
                onError,
              },
            );
          }}
        />
        <FieldLabel htmlFor={id}>{t('cases.documents.showToClient')}</FieldLabel>
      </Field>
      <NewVersionDialog document={document} />
      <ConfirmButton
        size="sm"
        label={t('cases.documents.remove')}
        name={t('cases.documents.removeNamed', { name })}
        title={t('cases.documents.removeTitle')}
        body={t('cases.documents.removeBody', { name })}
        confirm={t('cases.documents.remove')}
        disabled={remove.isPending}
        onConfirm={() =>
          remove.mutate(document.id, {
            onSuccess: () => toast.success(t('cases.documents.removed')),
            onError,
          })
        }
      />
    </div>
  );
}

function Item({ document, editable }: { document: CaseDocument; editable: boolean }) {
  const { t } = useTranslation();
  const shared = document.visibility === 'client';

  return (
    <li className="flex flex-col gap-2 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 type-body font-medium wrap-anywhere" dir="auto">
          {document.fileName}
        </p>
        <Badge variant={shared ? 'info' : 'outline'}>
          {t(shared ? 'cases.shared' : 'cases.internal')}
        </Badge>
      </div>
      <DocumentFacts document={document} />
      <div className="flex flex-wrap gap-2">
        <DownloadButton
          document={document}
          name={t('cases.documents.downloadNamed', { name: document.fileName })}
        />
        {document.version > 1 && <VersionsDialog document={document} />}
      </div>
      {editable && <Controls document={document} />}
    </li>
  );
}

export function DocumentsTab({ record }: { record: CaseDetail }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const [page, setPage] = useState(1);
  const documents = useDocuments(record.id, page);
  const editable =
    record.isActive && auth.status === 'authenticated' && can(auth.user.role, 'documents.write');

  return (
    <div className="flex max-w-prose flex-col gap-5">
      {editable && <UploadDialog caseId={record.id} />}
      <QueryState
        query={documents}
        loadingLabel={t('cases.documents.loading')}
        errorMessage={t('cases.documents.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('cases.documents.emptyTitle'),
          description: t('cases.documents.emptyBody'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-6">
            {DOCUMENT_FOLDERS.map((folder) => {
              const inFolder = data.items.filter((item) => item.folder === folder);
              if (inFolder.length === 0) return null;
              return (
                <section key={folder} className="flex flex-col gap-3">
                  <h2 className="type-subheading">{t(`cases.documents.folders.${folder}`)}</h2>
                  <ul className="flex flex-col gap-3">
                    {inFolder.map((item) => (
                      <Item key={item.groupId} document={item} editable={editable} />
                    ))}
                  </ul>
                </section>
              );
            })}
            <Pagination
              page={data.page}
              total={data.total}
              limit={DOCUMENTS_PER_PAGE}
              onChange={setPage}
            />
          </div>
        )}
      </QueryState>
    </div>
  );
}
