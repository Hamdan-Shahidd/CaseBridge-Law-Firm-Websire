import type { CaseDocument } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useApiErrorMessage } from '@/components/form/errors';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useDownload } from '../api/documents';

export function DownloadButton({ document, name }: { document: CaseDocument; name: string }) {
  const { t } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const download = useDownload();

  return (
    <Button
      size="sm"
      variant="secondary"
      className="self-start"
      aria-label={name}
      disabled={download.isPending}
      onClick={() =>
        download.mutate(document.id, {
          onError: (error) => toast.error(errorMessage(error)),
        })
      }
    >
      {download.isPending && <Spinner />}
      {t('cases.documents.download')}
    </Button>
  );
}
