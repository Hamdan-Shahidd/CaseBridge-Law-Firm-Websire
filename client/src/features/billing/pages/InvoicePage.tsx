import {
  can,
  formatRupees,
  OFFLINE_METHODS,
  type Invoice,
  type OfflinePayment,
} from '@casebridge/shared';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { PageHeader } from '@/components/content/PageHeader';
import { QueryState } from '@/components/data/QueryState';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { useApiErrorMessage } from '@/components/form/errors';
import { FormField } from '@/components/form/FormField';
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAuth } from '@/features/auth/auth-context';
import { ConfirmButton } from '@/features/cases/components/ConfirmButton';
import { useRecordPayment } from '@/features/payments/api/payments';
import { usePageMeta } from '@/lib/seo';
import { useDownloadInvoice, useInvoice, useInvoiceAction } from '../api/billing';
import { calendarDay, hoursAndMinutes } from '../components/dates';
import { InvoiceStatusBadge } from '../components/InvoiceStatusBadge';
import { Rupees } from '../components/money';

function RecordPayment({ invoice }: { invoice: Invoice }) {
  const { t } = useTranslation();
  const record = useRecordPayment(invoice.id);
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<OfflinePayment['method']>('cash');
  const [note, setNote] = useState('');
  const methodId = useId();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">{t('billing.record')}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('billing.recordTitle')}</DialogTitle>
          <DialogDescription>
            {t('billing.recordBody', { amount: formatRupees(invoice.total) })}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            record.mutate(
              { method, note },
              {
                onSuccess: () => {
                  toast.success(t('billing.recorded'));
                  setOpen(false);
                },
              },
            );
          }}
        >
          <Field>
            <FieldLabel htmlFor={methodId}>{t('billing.method')}</FieldLabel>
            <NativeSelect
              id={methodId}
              className="w-full"
              value={method}
              onChange={(event) => setMethod(event.target.value as OfflinePayment['method'])}
            >
              {OFFLINE_METHODS.map((name) => (
                <NativeSelectOption key={name} value={name}>
                  {t(`billing.methods.${name}`)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <FormField
            label={t('billing.note')}
            dir="auto"
            maxLength={200}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          {record.isError && <ApiErrorAlert error={record.error} />}
          <Button type="submit" className="self-start" disabled={record.isPending}>
            {record.isPending && <Spinner />}
            {t('billing.recordSave')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Actions({ invoice }: { invoice: Invoice }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const errorMessage = useApiErrorMessage();
  const issue = useInvoiceAction(invoice.id, 'issue');
  const voidIt = useInvoiceAction(invoice.id, 'void');
  const download = useDownloadInvoice('team');
  const role = auth.status === 'authenticated' ? auth.user.role : null;
  const busy = issue.isPending || voidIt.isPending;
  const failed = (error: unknown) => toast.error(errorMessage(error));
  const done = (message: 'billing.issued' | 'billing.voided') => ({
    onSuccess: () => void toast.success(t(message)),
    onError: failed,
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {invoice.status === 'draft' && (
          <Button disabled={busy} onClick={() => issue.mutate(undefined, done('billing.issued'))}>
            {issue.isPending && <Spinner />}
            {t('billing.issue')}
          </Button>
        )}
        {invoice.status === 'issued' && role && can(role, 'payments.record') && (
          <RecordPayment invoice={invoice} />
        )}
        <Button
          variant="outline"
          disabled={download.isPending}
          onClick={() => download.mutate(invoice, { onError: failed })}
        >
          {t('billing.download')}
        </Button>
        {(invoice.status === 'draft' || invoice.status === 'issued') && (
          <ConfirmButton
            label={t('billing.void')}
            title={t('billing.voidTitle')}
            body={t('billing.voidBody')}
            confirm={t('billing.void')}
            disabled={busy}
            onConfirm={() => voidIt.mutate(undefined, done('billing.voided'))}
          />
        )}
      </div>
      {invoice.status === 'paid' && (
        <p className="type-small text-muted-foreground">{t('billing.refundHint')}</p>
      )}
    </div>
  );
}

function View({ invoice }: { invoice: Invoice }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={invoice.number ?? t('billing.draftNumber')}>
        <InvoiceStatusBadge invoice={invoice} />
        <p>
          {t('billing.billedTo', { name: invoice.clientName })}
          {' · '}
          <bdi>{invoice.caseNumber}</bdi> <bdi>{invoice.caseTitle}</bdi>
        </p>
        <p className="type-small text-muted-foreground">
          {t('billing.due')}: {calendarDay(invoice.dueDate, i18n.language)}
        </p>
      </PageHeader>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('billing.description')}</TableHead>
            <TableHead>{t('billing.duration')}</TableHead>
            <TableHead className="text-end">{t('billing.amount')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {invoice.lines.map((line, index) => (
            <TableRow key={index}>
              <TableCell className="whitespace-normal" dir="auto">
                {line.description}
              </TableCell>
              <TableCell>
                {line.minutes !== null && <bdi dir="ltr">{hoursAndMinutes(line.minutes)}</bdi>}
              </TableCell>
              <TableCell className="text-end">
                <Rupees paisa={line.amount} />
              </TableCell>
            </TableRow>
          ))}
          <TableRow>
            <TableCell className="font-semibold">{t('billing.total')}</TableCell>
            <TableCell />
            <TableCell className="text-end font-semibold">
              <Rupees paisa={invoice.total} />
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
      {invoice.notes && (
        <p className="max-w-prose whitespace-pre-line" dir="auto">
          {invoice.notes}
        </p>
      )}
      <Actions invoice={invoice} />
    </div>
  );
}

export function InvoicePage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const invoice = useInvoice(id);
  usePageMeta({
    title: invoice.data?.number ?? t('billing.title'),
    description: t('billing.lead'),
    noIndex: true,
  });

  return (
    <div className="flex flex-col gap-6">
      {invoice.data && (
        <Link
          to={`/app/cases/${invoice.data.caseId}?tab=billing`}
          className="self-start text-primary underline underline-offset-4"
        >
          {t('billing.back')}
        </Link>
      )}
      <QueryState
        query={invoice}
        loadingLabel={t('billing.loading')}
        errorMessage={t('billing.notFound')}
      >
        {(data) => <View invoice={data} />}
      </QueryState>
    </div>
  );
}
