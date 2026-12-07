import { zodResolver } from '@hookform/resolvers/zod';
import { faqInputSchema, type CreateFaq, type Faq, type FaqInput } from '@casebridge/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PageHeader } from '@/components/content/PageHeader';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { firstError, useApiErrorMessage } from '@/components/form/errors';
import { FormField } from '@/components/form/FormField';
import { TextareaField } from '@/components/form/TextareaField';
import { Badge } from '@/components/ui/badge';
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
import { usePageMeta } from '@/lib/seo';
import { FAQS_PER_PAGE, useCreateFaq, useFaqs, useUpdateFaq } from '../api/faqs';

function FaqForm({ faq, onDone }: { faq?: Faq; onDone: () => void }) {
  const { t } = useTranslation();
  const create = useCreateFaq();
  const update = useUpdateFaq(faq?.id ?? '');
  const saving = faq ? update : create;
  const form = useForm<FaqInput, unknown, CreateFaq>({
    resolver: zodResolver(faqInputSchema),
    defaultValues: {
      question: faq?.question ?? '',
      answer: faq?.answer ?? '',
      order: faq?.order ?? 0,
      isActive: faq?.isActive ?? true,
    },
  });
  const { errors } = form.formState;
  const submit = form.handleSubmit((values) =>
    saving.mutate(values, {
      onSuccess: () => {
        toast.success(t('faqs.saved'));
        onDone();
      },
    }),
  );

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      <FormField
        label={t('faqs.question')}
        dir="auto"
        error={errors.question}
        {...form.register('question')}
      />
      <TextareaField
        label={t('faqs.answer')}
        dir="auto"
        rows={4}
        error={errors.answer}
        {...form.register('answer')}
      />
      <FormField
        label={t('faqs.order')}
        type="number"
        min={0}
        error={firstError(errors.order)}
        {...form.register('order')}
      />
      {saving.isError && <ApiErrorAlert error={saving.error} />}
      <Button type="submit" disabled={saving.isPending} className="self-start">
        {saving.isPending && <Spinner />}
        {t('faqs.save')}
      </Button>
    </form>
  );
}

function FaqDialog({ faq }: { faq?: Faq }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {faq ? (
          <Button size="sm" variant="outline">
            {t('faqs.edit')}
          </Button>
        ) : (
          <Button>{t('faqs.add')}</Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{faq ? t('faqs.editTitle') : t('faqs.add')}</DialogTitle>
          <DialogDescription>{t('faqs.publicNote')}</DialogDescription>
        </DialogHeader>
        <FaqForm faq={faq} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function FaqItem({ faq }: { faq: Faq }) {
  const { t } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const update = useUpdateFaq(faq.id);

  return (
    <li className="flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="me-auto type-subheading" dir="auto">
          {faq.question}
        </h2>
        <Badge variant={faq.isActive ? 'success' : 'outline'}>
          {faq.isActive ? t('faqs.shown') : t('faqs.hidden')}
        </Badge>
      </div>
      <p className="type-body whitespace-pre-line wrap-anywhere" dir="auto">
        {faq.answer}
      </p>
      <div className="flex flex-wrap gap-2">
        <FaqDialog faq={faq} />
        <Button
          size="sm"
          variant={faq.isActive ? 'destructive-soft' : 'outline'}
          disabled={update.isPending}
          onClick={() =>
            update.mutate(
              { isActive: !faq.isActive },
              {
                onSuccess: () => toast.success(t('faqs.saved')),
                onError: (error) => toast.error(errorMessage(error)),
              },
            )
          }
        >
          {faq.isActive ? t('faqs.stopUsing') : t('faqs.use')}
        </Button>
      </div>
    </li>
  );
}

export function FaqsPage() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const faqs = useFaqs(page);
  usePageMeta({ title: t('faqs.title'), description: t('faqs.lead'), noIndex: true });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('faqs.title')} lead={t('faqs.lead')}>
        <FaqDialog />
      </PageHeader>
      <QueryState
        query={faqs}
        loadingLabel={t('faqs.loading')}
        errorMessage={t('faqs.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('faqs.emptyTitle'),
          description: t('faqs.empty'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <ul className="flex flex-col divide-y rounded-xl border bg-card">
              {data.items.map((faq) => (
                <FaqItem key={faq.id} faq={faq} />
              ))}
            </ul>
            <Pagination
              page={data.page}
              total={data.total}
              limit={FAQS_PER_PAGE}
              onChange={setPage}
            />
          </div>
        )}
      </QueryState>
    </div>
  );
}
