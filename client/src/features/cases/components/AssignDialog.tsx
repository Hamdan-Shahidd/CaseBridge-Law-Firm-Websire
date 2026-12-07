import type { CaseDetail } from '@casebridge/shared';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { QueryState } from '@/components/data/QueryState';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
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
import { Field, FieldError, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { useIntakeLawyers } from '@/features/intakes/api/intakes';
import { useAssignLawyers } from '../api/cases';

type Lawyer = { id: string; name: string };
type Props = { record: CaseDetail; done: () => void };

function AssignForm({ record, lawyers, done }: Props & { lawyers: Lawyer[] }) {
  const { t } = useTranslation();
  const id = useId();
  const assign = useAssignLawyers(record.id);
  // A lawyer who has since been deactivated cannot stay on the case, so is not pre-chosen.
  const [chosen, setChosen] = useState(() =>
    record.lawyers.map((l) => l.id).filter((own) => lawyers.some((l) => l.id === own)),
  );
  const toggle = (lawyerId: string, on: boolean) =>
    setChosen((now) => (on ? [...now, lawyerId] : now.filter((other) => other !== lawyerId)));

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (chosen.length === 0) return;
        assign.mutate(chosen, {
          onSuccess: () => {
            toast.success(t('cases.lawyersSaved'));
            done();
          },
        });
      }}
    >
      <FieldSet>
        <FieldLegend variant="label">{t('intakes.assigned')}</FieldLegend>
        {lawyers.map((lawyer) => (
          <Field key={lawyer.id} orientation="horizontal">
            <Checkbox
              id={`${id}-${lawyer.id}`}
              checked={chosen.includes(lawyer.id)}
              onCheckedChange={(checked) => toggle(lawyer.id, checked === true)}
            />
            <FieldLabel htmlFor={`${id}-${lawyer.id}`}>{lawyer.name}</FieldLabel>
          </Field>
        ))}
        {chosen.length === 0 && <FieldError>{t('cases.chooseLawyer')}</FieldError>}
      </FieldSet>
      <ApiErrorAlert error={assign.error} />
      <Button
        type="submit"
        size="lg"
        disabled={assign.isPending || chosen.length === 0}
        className="self-start"
      >
        {assign.isPending && <Spinner />}
        {t('cases.saveLawyers')}
      </Button>
    </form>
  );
}

function LoadedForm({ record, done }: Props) {
  const { t } = useTranslation();
  const lawyers = useIntakeLawyers(true);
  return (
    <QueryState
      query={lawyers}
      loadingLabel={t('lawyers.loading')}
      errorMessage={t('lawyers.loadFailed')}
      empty={{
        when: (data) => data.length === 0,
        title: t('lawyers.emptyTitle'),
        description: t('availability.noLawyers'),
      }}
    >
      {(data) => <AssignForm record={record} lawyers={data} done={done} />}
    </QueryState>
  );
}

export function AssignDialog({ record }: { record: CaseDetail }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">{t('cases.changeLawyers')}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('cases.changeLawyers')}</DialogTitle>
          <DialogDescription>{t('cases.changeLawyersHint')}</DialogDescription>
        </DialogHeader>
        <LoadedForm record={record} done={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
