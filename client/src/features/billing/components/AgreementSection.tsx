import {
  FEE_KINDS,
  formatRupees,
  parseRupees,
  type FeeAgreement,
  type FeeKind,
} from '@casebridge/shared';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { QueryState } from '@/components/data/QueryState';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { FormField } from '@/components/form/FormField';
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
import { useAgreement, useSetAgreement } from '../api/billing';

function AgreementForm({
  caseId,
  current,
  onDone,
}: {
  caseId: string;
  current: FeeAgreement | null;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const save = useSetAgreement(caseId);
  const kindId = useId();
  const [kind, setKind] = useState<FeeKind>(current?.kind ?? 'hourly');
  const [amount, setAmount] = useState(current ? String(current.amount / 100) : '');
  const [terms, setTerms] = useState(current?.terms ?? '');
  const [wrong, setWrong] = useState(false);

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const paisa = parseRupees(amount);
        setWrong(paisa === null || paisa < 100);
        if (paisa === null || paisa < 100) return;
        save.mutate(
          { kind, amount: paisa, terms },
          {
            onSuccess: () => {
              toast.success(t('billing.saved'));
              onDone();
            },
          },
        );
      }}
    >
      <Field>
        <FieldLabel htmlFor={kindId}>{t('billing.kind')}</FieldLabel>
        <NativeSelect
          id={kindId}
          className="w-full"
          value={kind}
          onChange={(event) => setKind(event.target.value as FeeKind)}
        >
          {FEE_KINDS.map((name) => (
            <NativeSelectOption key={name} value={name}>
              {t(`billing.kinds.${name}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <FormField
        label={t('billing.rate')}
        inputMode="decimal"
        dir="ltr"
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
        error={wrong ? { type: 'custom', message: 'validation.amount' } : undefined}
      />
      <TextareaField
        label={t('billing.terms')}
        dir="auto"
        rows={3}
        maxLength={2000}
        value={terms}
        onChange={(event) => setTerms(event.target.value)}
      />
      {save.isError && <ApiErrorAlert error={save.error} />}
      <Button type="submit" className="self-start" disabled={save.isPending}>
        {save.isPending && <Spinner />}
        {t('billing.saveAgreement')}
      </Button>
    </form>
  );
}

export function AgreementSection({ caseId, editable }: { caseId: string; editable: boolean }) {
  const { t } = useTranslation();
  const agreement = useAgreement(caseId);
  const [open, setOpen] = useState(false);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="type-heading">{t('billing.agreement')}</h2>
      <QueryState
        query={agreement}
        loadingLabel={t('billing.agreementLoading')}
        errorMessage={t('billing.agreementFailed')}
      >
        {(current) => (
          <div className="flex flex-col items-start gap-2">
            {current ? (
              <>
                <p className="type-body font-semibold">
                  {t(current.kind === 'hourly' ? 'billing.perHour' : 'billing.fixedFee', {
                    amount: formatRupees(current.amount),
                  })}
                </p>
                {current.terms && (
                  <p className="type-small whitespace-pre-line text-muted-foreground" dir="auto">
                    {current.terms}
                  </p>
                )}
              </>
            ) : (
              <p className="text-muted-foreground">{t('billing.noAgreement')}</p>
            )}
            {editable && (
              <Dialog open={open} onOpenChange={setOpen}>
                <DialogTrigger asChild>
                  <Button variant="outline">
                    {current ? t('billing.changeAgreement') : t('billing.setAgreement')}
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>{t('billing.agreementTitle')}</DialogTitle>
                    <DialogDescription>{t('billing.agreementBody')}</DialogDescription>
                  </DialogHeader>
                  <AgreementForm caseId={caseId} current={current} onDone={() => setOpen(false)} />
                </DialogContent>
              </Dialog>
            )}
          </div>
        )}
      </QueryState>
    </section>
  );
}
