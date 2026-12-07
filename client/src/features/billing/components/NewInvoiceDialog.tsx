import { parseRupees, type CaseDetail } from '@casebridge/shared';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { FormField } from '@/components/form/FormField';
import { TextareaField } from '@/components/form/TextareaField';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { useAgreement, useCreateInvoice, useTimeEntries } from '../api/billing';
import { calendarDay, hoursAndMinutes } from './dates';

interface Line {
  key: number;
  description: string;
  amount: string;
}

function UnbilledTime({
  caseId,
  chosen,
  onChange,
}: {
  caseId: string;
  chosen: string[];
  onChange: (ids: string[]) => void;
}) {
  const { t, i18n } = useTranslation();
  const agreement = useAgreement(caseId);
  const entries = useTimeEntries(caseId, 1, true);
  const base = useId();

  if (!entries.data || agreement.isPending) return null;
  if (entries.data.items.length === 0) {
    return <p className="type-small text-muted-foreground">{t('billing.noUnbilled')}</p>;
  }
  if (agreement.data?.kind !== 'hourly') {
    return <p className="type-small text-muted-foreground">{t('billing.needsHourly')}</p>;
  }
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="type-small font-semibold">{t('billing.includeTime')}</legend>
      {entries.data.items.map((entry) => (
        <Field key={entry.id} orientation="horizontal">
          <Checkbox
            id={`${base}-${entry.id}`}
            checked={chosen.includes(entry.id)}
            onCheckedChange={(value) =>
              onChange(
                value === true ? [...chosen, entry.id] : chosen.filter((x) => x !== entry.id),
              )
            }
          />
          <FieldLabel htmlFor={`${base}-${entry.id}`} className="font-normal">
            <span dir="auto">
              {calendarDay(entry.date, i18n.language)} · {hoursAndMinutes(entry.minutes)} ·{' '}
              {entry.description}
            </span>
          </FieldLabel>
        </Field>
      ))}
    </fieldset>
  );
}

function InvoiceForm({ record }: { record: CaseDetail }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const create = useCreateInvoice(record.id);
  const clientId = useId();
  const [client, setClient] = useState(record.clients[0]?.id ?? '');
  const [entries, setEntries] = useState<string[]>([]);
  const [lines, setLines] = useState<Line[]>([{ key: 0, description: '', amount: '' }]);
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [problem, setProblem] = useState<
    'validation.amount' | 'billing.needSomething' | 'validation.date' | null
  >(null);

  const change = (key: number, part: Partial<Line>) =>
    setLines(lines.map((line) => (line.key === key ? { ...line, ...part } : line)));

  function submit() {
    const used = lines.filter((line) => line.description.trim() || line.amount.trim());
    const priced = used.map((line) => ({
      description: line.description.trim(),
      amount: parseRupees(line.amount),
    }));
    if (priced.some((line) => !line.description || line.amount === null || line.amount < 100)) {
      return setProblem('validation.amount');
    }
    if (priced.length + entries.length === 0) return setProblem('billing.needSomething');
    if (!dueDate) return setProblem('validation.date');
    setProblem(null);
    create.mutate(
      {
        clientId: client,
        timeEntryIds: entries,
        lines: priced.map((line) => ({ ...line, amount: line.amount ?? 0 })),
        dueDate,
        notes,
      },
      { onSuccess: (invoice) => void navigate(`/app/invoices/${invoice.id}`) },
    );
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Field>
        <FieldLabel htmlFor={clientId}>{t('billing.client')}</FieldLabel>
        <NativeSelect
          id={clientId}
          className="w-full"
          value={client}
          onChange={(event) => setClient(event.target.value)}
        >
          {record.clients.map((person) => (
            <NativeSelectOption key={person.id} value={person.id}>
              {person.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <UnbilledTime caseId={record.id} chosen={entries} onChange={setEntries} />
      <fieldset className="flex flex-col gap-3">
        <legend className="type-small font-semibold">{t('billing.lines')}</legend>
        {lines.map((line) => (
          <div key={line.key} className="grid gap-3 sm:grid-cols-[1fr_8rem]">
            <FormField
              label={t('billing.lineDescription')}
              dir="auto"
              maxLength={200}
              value={line.description}
              onChange={(event) => change(line.key, { description: event.target.value })}
            />
            <FormField
              label={t('billing.lineAmount')}
              inputMode="decimal"
              dir="ltr"
              value={line.amount}
              onChange={(event) => change(line.key, { amount: event.target.value })}
            />
          </div>
        ))}
        <Button
          type="button"
          variant="link"
          className="self-start"
          disabled={lines.length >= 50}
          onClick={() => setLines([...lines, { key: lines.length, description: '', amount: '' }])}
        >
          {t('billing.addLine')}
        </Button>
      </fieldset>
      <FormField
        label={t('billing.dueDate')}
        type="date"
        value={dueDate}
        onChange={(event) => setDueDate(event.target.value)}
      />
      <TextareaField
        label={t('billing.notes')}
        dir="auto"
        rows={2}
        maxLength={1000}
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
      />
      {problem && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{t(problem)}</AlertDescription>
        </Alert>
      )}
      {create.isError && <ApiErrorAlert error={create.error} />}
      <Button type="submit" className="self-start" disabled={create.isPending || !client}>
        {create.isPending && <Spinner />}
        {t('billing.create')}
      </Button>
    </form>
  );
}

export function NewInvoiceDialog({ record }: { record: CaseDetail }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="self-start">{t('billing.newInvoice')}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('billing.newInvoice')}</DialogTitle>
          <DialogDescription>{t('billing.newInvoiceBody')}</DialogDescription>
        </DialogHeader>
        <InvoiceForm record={record} />
      </DialogContent>
    </Dialog>
  );
}
