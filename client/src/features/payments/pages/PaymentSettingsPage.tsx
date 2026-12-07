import {
  BOOKING_CHARGES,
  parseRupees,
  paymentSettingsSchema,
  type BookingCharge,
  type PaymentSettingsResponse,
} from '@casebridge/shared';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PageHeader } from '@/components/content/PageHeader';
import { QueryState } from '@/components/data/QueryState';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { FormField } from '@/components/form/FormField';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldContent, FieldDescription, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { usePageMeta } from '@/lib/seo';
import { usePaymentSettings, useSavePaymentSettings } from '../api/payments';

const rupees = (paisa: number) => (paisa ? String(paisa / 100) : '');

function Form({ saved }: { saved: PaymentSettingsResponse }) {
  const { t } = useTranslation();
  const save = useSavePaymentSettings();
  const chargeId = useId();
  const demoId = useId();
  const [charge, setCharge] = useState<BookingCharge>(saved.settings.bookingCharge);
  const [fee, setFee] = useState(rupees(saved.settings.consultationFee));
  const [deposit, setDeposit] = useState(rupees(saved.settings.deposit));
  const [demo, setDemo] = useState(saved.settings.demoMode);
  const [wrong, setWrong] = useState<string[]>([]);
  const errorFor = (name: string) =>
    wrong.includes(name) ? { type: 'custom', message: 'validation.amount' } : undefined;

  function submit() {
    const amount = (text: string) => (text.trim() ? parseRupees(text) : 0);
    const unreadable = [
      ...(amount(fee) === null ? ['consultationFee'] : []),
      ...(amount(deposit) === null ? ['deposit'] : []),
    ];
    const result = paymentSettingsSchema.safeParse({
      bookingCharge: charge,
      consultationFee: amount(fee) ?? 0,
      deposit: amount(deposit) ?? 0,
      demoMode: demo,
    });
    const refused = result.success ? [] : result.error.issues.map((issue) => String(issue.path[0]));
    setWrong([...unreadable, ...refused]);
    if (unreadable.length || !result.success) return;
    save.mutate(result.data, { onSuccess: () => toast.success(t('paymentSettings.saved')) });
  }

  return (
    <form
      noValidate
      className="flex max-w-prose flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <p>
        {saved.safepay === 'sandbox'
          ? t('paymentSettings.safepaySandbox')
          : saved.safepay === 'production'
            ? t('paymentSettings.safepayProduction')
            : t('paymentSettings.safepayNone')}
      </p>
      {!saved.safepay && !demo && (
        <Alert variant="info" role="status">
          <AlertDescription>{t('paymentSettings.nothing')}</AlertDescription>
        </Alert>
      )}
      <Field>
        <FieldLabel htmlFor={chargeId}>{t('paymentSettings.charge')}</FieldLabel>
        <NativeSelect
          id={chargeId}
          className="w-full"
          value={charge}
          onChange={(event) => setCharge(event.target.value as BookingCharge)}
        >
          {BOOKING_CHARGES.map((name) => (
            <NativeSelectOption key={name} value={name}>
              {t(`paymentSettings.charges.${name}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <FormField
        label={t('paymentSettings.fee')}
        inputMode="decimal"
        dir="ltr"
        value={fee}
        onChange={(event) => setFee(event.target.value)}
        error={errorFor('consultationFee')}
      />
      {charge === 'deposit' && (
        <FormField
          label={t('paymentSettings.deposit')}
          inputMode="decimal"
          dir="ltr"
          value={deposit}
          onChange={(event) => setDeposit(event.target.value)}
          error={errorFor('deposit')}
        />
      )}
      <Field orientation="horizontal">
        <Checkbox id={demoId} checked={demo} onCheckedChange={(value) => setDemo(value === true)} />
        <FieldContent>
          <FieldLabel htmlFor={demoId}>{t('paymentSettings.demo')}</FieldLabel>
          <FieldDescription>{t('paymentSettings.demoHint')}</FieldDescription>
        </FieldContent>
      </Field>
      {save.isError && <ApiErrorAlert error={save.error} />}
      <Button type="submit" className="self-start" disabled={save.isPending}>
        {save.isPending && <Spinner />}
        {t('paymentSettings.save')}
      </Button>
    </form>
  );
}

export function PaymentSettingsPage() {
  const { t } = useTranslation();
  const settings = usePaymentSettings();
  usePageMeta({
    title: t('paymentSettings.title'),
    description: t('paymentSettings.lead'),
    noIndex: true,
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('paymentSettings.title')} lead={t('paymentSettings.lead')} />
      <QueryState
        query={settings}
        loadingLabel={t('paymentSettings.loading')}
        errorMessage={t('paymentSettings.loadFailed')}
      >
        {(data) => <Form saved={data} />}
      </QueryState>
    </div>
  );
}
