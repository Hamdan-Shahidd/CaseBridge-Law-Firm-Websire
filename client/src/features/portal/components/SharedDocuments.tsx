import type { PortalCaseDetail } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useApiErrorMessage } from '@/components/form/errors';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useDownload } from '@/features/cases/api/documents';
import { formatSize } from '@/features/cases/files';
import { formatDate } from '@/lib/dates';

type Shared = PortalCaseDetail['documents'][number];

function Row({ document }: { document: Shared }) {
  const { t, i18n } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const download = useDownload();

  return (
    <li className="flex items-center gap-3 p-4">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="type-body wrap-anywhere">
          <bdi>{document.fileName}</bdi>
        </span>
        <span className="type-small text-muted-foreground">
          {formatDate(document.createdAt, i18n.language)},{' '}
          {formatSize(document.size, i18n.language)}
        </span>
      </div>
      <Button
        variant="secondary"
        className="h-11"
        aria-label={t('portal.downloadNamed', { name: document.fileName })}
        disabled={download.isPending}
        onClick={() =>
          download.mutate(document.id, {
            onError: (error) => toast.error(errorMessage(error)),
          })
        }
      >
        {download.isPending && <Spinner />}
        {t('portal.download')}
      </Button>
    </li>
  );
}

export function SharedDocuments({ documents }: { documents: Shared[] }) {
  const { t } = useTranslation();

  return (
    <section aria-labelledby="shared-title" className="flex flex-col gap-3">
      <h2 id="shared-title" className="type-heading">
        {t('portal.sharedTitle')}
      </h2>
      {documents.length === 0 ? (
        <p className="text-muted-foreground">{t('portal.sharedEmpty')}</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border bg-card">
          {documents.map((document) => (
            <Row key={document.id} document={document} />
          ))}
        </ul>
      )}
    </section>
  );
}
