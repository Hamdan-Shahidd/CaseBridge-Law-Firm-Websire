import { DRAFT_TEMPLATES, type CaseDetail, type DraftTemplate } from '@casebridge/shared';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { TextareaField } from '@/components/form/TextareaField';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { formatDateTime } from '@/lib/dates';
import { DRAFTS_PER_PAGE, useCreateDraft, useDrafts } from '../api/drafts';
import { DraftBadge } from './DraftBadge';

function NewDraftDialog({ caseId }: { caseId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const create = useCreateDraft(caseId);
  const [open, setOpen] = useState(false);
  const [template, setTemplate] = useState<DraftTemplate>('legal_notice');
  const [facts, setFacts] = useState('');
  const templateId = useId();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="self-start">{t('drafts.new')}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('drafts.newTitle')}</DialogTitle>
          <DialogDescription>{t('drafts.newBody')}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            create.mutate(
              { template, facts: facts.trim() },
              { onSuccess: (draft) => void navigate(`/app/drafts/${draft.id}`) },
            );
          }}
        >
          <Field>
            <FieldLabel htmlFor={templateId}>{t('drafts.template')}</FieldLabel>
            <NativeSelect
              id={templateId}
              className="w-full"
              value={template}
              onChange={(event) => setTemplate(event.target.value as DraftTemplate)}
            >
              {DRAFT_TEMPLATES.map((name) => (
                <NativeSelectOption key={name} value={name}>
                  {t(`drafts.templates.${name}`)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <TextareaField
            label={t('drafts.facts')}
            description={t('drafts.factsHint')}
            dir="auto"
            rows={4}
            maxLength={3000}
            value={facts}
            onChange={(event) => setFacts(event.target.value)}
          />
          {create.isError && <ApiErrorAlert error={create.error} />}
          <Button type="submit" disabled={create.isPending} className="self-start">
            {create.isPending && <Spinner />}
            {create.isPending ? t('drafts.creating') : t('drafts.create')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DraftsTab({ record }: { record: CaseDetail }) {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(1);
  const drafts = useDrafts(record.id, page);

  return (
    <div className="flex flex-col gap-4">
      {record.isActive && <NewDraftDialog caseId={record.id} />}
      <QueryState
        query={drafts}
        loadingLabel={t('drafts.loading')}
        errorMessage={t('drafts.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('drafts.emptyTitle'),
          description: t('drafts.empty'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <ul className="flex flex-col divide-y rounded-xl border bg-card">
              {data.items.map((draft) => (
                <li key={draft.id} className="flex flex-wrap items-center gap-3 p-4">
                  <div className="me-auto flex flex-col gap-1">
                    <Link
                      to={`/app/drafts/${draft.id}`}
                      className="text-primary underline underline-offset-4"
                    >
                      <bdi>{draft.title}</bdi>
                    </Link>
                    <span className="type-caption text-muted-foreground">
                      {formatDateTime(draft.updatedAt, i18n.language)}
                    </span>
                  </div>
                  <DraftBadge draft={draft} />
                </li>
              ))}
            </ul>
            <Pagination
              page={data.page}
              total={data.total}
              limit={DRAFTS_PER_PAGE}
              onChange={setPage}
            />
          </div>
        )}
      </QueryState>
    </div>
  );
}
