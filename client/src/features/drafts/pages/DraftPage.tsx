import type { Draft, TiptapDoc } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { PageHeader } from '@/components/content/PageHeader';
import { QueryState } from '@/components/data/QueryState';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { useApiErrorMessage } from '@/components/form/errors';
import { FormField } from '@/components/form/FormField';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { usePageMeta } from '@/lib/seo';
import {
  useApproveDraft,
  useDownloadDraft,
  useDraft,
  useSaveDraft,
  useShareDraft,
} from '../api/drafts';
import { DraftBadge } from '../components/DraftBadge';
import { DraftEditor } from '../components/DraftEditor';

function Workspace({ draft }: { draft: Draft }) {
  const { t } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const save = useSaveDraft(draft.id);
  const approve = useApproveDraft(draft.id);
  const share = useShareDraft(draft.id);
  const download = useDownloadDraft(draft.id);
  const [title, setTitle] = useState(draft.title);
  const [content, setContent] = useState<TiptapDoc | null>(null);
  const changed = content !== null || title.trim() !== draft.title;
  const busy = save.isPending || approve.isPending || share.isPending;
  const failed = (error: unknown) => toast.error(errorMessage(error));

  return (
    <div className="flex max-w-prose flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <DraftBadge draft={draft} />
        {draft.approvedByName && (
          <span className="type-small text-muted-foreground">
            {t('drafts.approvedBy', { name: draft.approvedByName })}
          </span>
        )}
      </div>
      {draft.aiText === 'skipped' && (
        <Alert variant="info" role="status">
          <AlertDescription>{t('drafts.aiSkipped')}</AlertDescription>
        </Alert>
      )}
      {draft.aiText === 'failed' && (
        <Alert variant="warning" role="status">
          <AlertDescription>{t('drafts.aiFailed')}</AlertDescription>
        </Alert>
      )}
      {draft.status !== 'approved' && draft.placeholders > 0 && (
        <Alert variant="warning" role="status">
          <AlertDescription>{t('drafts.gaps', { count: draft.placeholders })}</AlertDescription>
        </Alert>
      )}
      <FormField
        label={t('drafts.titleLabel')}
        dir="auto"
        maxLength={150}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
      <DraftEditor content={draft.content} editable onChange={setContent} />
      {save.isError && <ApiErrorAlert error={save.error} />}
      {changed && (
        <p role="status" className="type-small text-muted-foreground">
          {t('drafts.unsaved')}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={!changed || busy || !title.trim()}
          onClick={() =>
            save.mutate(
              { title: title.trim(), ...(content && { content }) },
              {
                onSuccess: () => {
                  setContent(null);
                  toast.success(t('drafts.saved'));
                },
              },
            )
          }
        >
          {save.isPending && <Spinner />}
          {t('drafts.save')}
        </Button>
        {draft.status !== 'approved' && (
          <Button
            variant="secondary"
            disabled={changed || busy}
            onClick={() =>
              approve.mutate(undefined, {
                onSuccess: () => toast.success(t('drafts.approvedToast')),
                onError: failed,
              })
            }
          >
            {t('drafts.approve')}
          </Button>
        )}
        <Button
          variant="outline"
          disabled={changed || download.isPending}
          onClick={() => download.mutate(draft.title, { onError: failed })}
        >
          {t('drafts.download')}
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline" disabled={changed || busy || draft.status !== 'approved'}>
              {t('drafts.share')}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t('drafts.shareTitle')}</AlertDialogTitle>
              <AlertDialogDescription>{t('drafts.shareBody')}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
              <AlertDialogAction
                onClick={() =>
                  share.mutate(undefined, {
                    onSuccess: () => toast.success(t('drafts.sharedToast')),
                    onError: failed,
                  })
                }
              >
                {t('drafts.share')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}

export function DraftPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const draft = useDraft(id);
  usePageMeta({
    title: draft.data?.title ?? t('drafts.newTitle'),
    description: t('drafts.newBody'),
    noIndex: true,
  });

  return (
    <div className="flex flex-col gap-6">
      {draft.data && (
        <Link
          to={`/app/cases/${draft.data.caseId}?tab=drafts`}
          className="self-start text-primary underline underline-offset-4"
        >
          {t('drafts.back')}
        </Link>
      )}
      <QueryState
        query={draft}
        loadingLabel={t('drafts.loading')}
        errorMessage={t('drafts.notFound')}
      >
        {(data) => (
          <>
            <PageHeader title={data.title} />
            <Workspace key={data.id} draft={data} />
          </>
        )}
      </QueryState>
    </div>
  );
}
