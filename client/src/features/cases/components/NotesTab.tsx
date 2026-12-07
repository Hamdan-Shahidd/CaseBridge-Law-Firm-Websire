import { can, createCaseNoteSchema, type CaseDetail, type CaseNote } from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { useApiErrorMessage } from '@/components/form/errors';
import { TextareaField } from '@/components/form/TextareaField';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/features/auth/auth-context';
import { formatDateTime } from '@/lib/dates';
import { ENTRIES_PER_PAGE, useAddNote, useHideNote, useNotes } from '../api/cases';
import { ConfirmButton } from './ConfirmButton';

function NoteForm({ caseId, added }: { caseId: string; added: () => void }) {
  const { t } = useTranslation();
  const add = useAddNote(caseId);
  const form = useForm({
    resolver: zodResolver(createCaseNoteSchema),
    defaultValues: { body: '' },
  });
  const onSubmit = form.handleSubmit(({ body }) =>
    add.mutate(body, {
      onSuccess: () => {
        form.reset();
        added();
        toast.success(t('cases.notes.added'));
      },
    }),
  );

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="flex flex-col gap-3">
      <TextareaField
        label={t('cases.notes.new')}
        description={t('cases.notes.hint')}
        rows={4}
        dir="auto"
        error={form.formState.errors.body}
        {...form.register('body')}
      />
      <ApiErrorAlert error={add.error} />
      <Button type="submit" disabled={add.isPending} className="self-start">
        {add.isPending && <Spinner />}
        {t('cases.notes.add')}
      </Button>
    </form>
  );
}

function Note({ note, hide }: { note: CaseNote; hide: ((id: string) => void) | undefined }) {
  const { t, i18n } = useTranslation();
  const name = note.authorName ?? '';
  const date = formatDateTime(note.createdAt, i18n.language);

  return (
    <li className="flex flex-col gap-2 rounded-lg border bg-card p-4">
      <p className="type-small text-muted-foreground">
        <bdi>{name}</bdi> · {date}
      </p>
      <p className="type-body whitespace-pre-line wrap-anywhere" dir="auto">
        {note.body}
      </p>
      {hide && note.mayHide && (
        <ConfirmButton
          size="sm"
          className="self-start"
          label={t('cases.hide')}
          name={t('cases.notes.hideNamed', { name, date })}
          title={t('cases.notes.hideTitle')}
          body={t('cases.notes.hideBody')}
          confirm={t('cases.hide')}
          onConfirm={() => hide(note.id)}
        />
      )}
    </li>
  );
}

export function NotesTab({ record }: { record: CaseDetail }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const errorMessage = useApiErrorMessage();
  const [page, setPage] = useState(1);
  const notes = useNotes(record.id, page);
  const hideNote = useHideNote(record.id);
  const editable =
    record.isActive && auth.status === 'authenticated' && can(auth.user.role, 'caseNotes.write');

  const hide = (noteId: string) =>
    hideNote.mutate(noteId, {
      onSuccess: () => toast.success(t('cases.notes.hidden')),
      onError: (error) => toast.error(errorMessage(error)),
    });

  return (
    <div className="flex max-w-prose flex-col gap-6">
      {editable && <NoteForm caseId={record.id} added={() => setPage(1)} />}
      <QueryState
        query={notes}
        loadingLabel={t('cases.notes.loading')}
        errorMessage={t('cases.notes.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('cases.notes.emptyTitle'),
          description: t('cases.notes.emptyBody'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <ul className="flex flex-col gap-3">
              {data.items.map((note) => (
                <Note key={note.id} note={note} hide={editable ? hide : undefined} />
              ))}
            </ul>
            <Pagination
              page={data.page}
              total={data.total}
              limit={ENTRIES_PER_PAGE}
              onChange={setPage}
            />
          </div>
        )}
      </QueryState>
    </div>
  );
}
