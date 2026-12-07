import { openCaseSchema, type Intake } from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useId } from 'react';
import { useController, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { z } from 'zod';
import { QueryState } from '@/components/data/QueryState';
import { useApiErrorMessage, useErrorText } from '@/components/form/errors';
import { FormField } from '@/components/form/FormField';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldError, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/features/auth/auth-context';
import { useIntakeLawyers, useOpenCase } from '../api/intakes';

type Values = z.input<typeof openCaseSchema>;
type Lawyer = { id: string; name: string };

function CaseForm({
  intake,
  lawyers,
  open,
}: {
  intake: Intake;
  lawyers: Lawyer[];
  open: ReturnType<typeof useOpenCase>;
}) {
  const { t } = useTranslation();
  const auth = useAuth();
  const errorText = useErrorText();
  const lawyerId = useId();
  const me = auth.status === 'authenticated' ? auth.user.id : '';
  const form = useForm({
    resolver: zodResolver(openCaseSchema),
    defaultValues: {
      title: '',
      court: '',
      // A Lawyer opening a case usually takes it on.
      lawyerIds: lawyers.some((lawyer) => lawyer.id === me) ? [me] : [],
    } as Values,
  });
  const { errors } = form.formState;
  const chosen = useController({ control: form.control, name: 'lawyerIds' }).field;
  const selected = chosen.value ?? [];
  const onSubmit = form.handleSubmit((values) => open.mutate(values));

  return (
    <form
      onSubmit={(event) => void onSubmit(event)}
      noValidate
      className="flex max-w-prose flex-col gap-5"
    >
      <FormField
        label={t('intakes.caseTitle')}
        description={t('intakes.caseTitleHint')}
        dir="auto"
        error={errors.title}
        {...form.register('title')}
      />
      <FormField
        label={t('common.optional', { label: t('intakes.court') })}
        dir="auto"
        error={errors.court}
        {...form.register('court')}
      />
      <FieldSet>
        <FieldLegend variant="label">{t('intakes.assigned')}</FieldLegend>
        {lawyers.map((lawyer) => (
          <Field key={lawyer.id} orientation="horizontal">
            <Checkbox
              id={`${lawyerId}-${lawyer.id}`}
              checked={selected.includes(lawyer.id)}
              onCheckedChange={(checked) =>
                chosen.onChange(
                  checked === true
                    ? [...selected, lawyer.id]
                    : selected.filter((other) => other !== lawyer.id),
                )
              }
            />
            <FieldLabel htmlFor={`${lawyerId}-${lawyer.id}`}>{lawyer.name}</FieldLabel>
          </Field>
        ))}
        {errors.lawyerIds && <FieldError>{errorText(errors.lawyerIds.message)}</FieldError>}
      </FieldSet>
      <p className="type-small text-muted-foreground">
        {t('intakes.inviteNote')} <bdi>{intake.client.email}</bdi>
      </p>
      <Button type="submit" size="lg" disabled={open.isPending} className="self-start">
        {open.isPending && <Spinner />}
        {open.isPending ? t('intakes.opening') : t('intakes.openCase')}
      </Button>
    </form>
  );
}

/** Opening the case: blocked, with the reason shown, until a Lawyer has cleared the check. */
export function OpenCasePanel({ intake, unsaved }: { intake: Intake; unsaved: boolean }) {
  const { t } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const open = useOpenCase(intake.id);
  const ready = intake.status === 'cleared' && intake.client.email !== null && !unsaved;
  const lawyers = useIntakeLawyers(ready);

  if (intake.case) {
    return (
      <Alert variant="success" role="status" className="max-w-prose">
        <AlertTitle>
          {t('intakes.opened', { number: intake.case.caseNumber })} <bdi>{intake.case.title}</bdi>
        </AlertTitle>
        <AlertDescription>
          {open.data && (
            <p>
              {t(`intakes.invite.${open.data.invite}`)} <bdi>{intake.client.email}</bdi>
            </p>
          )}
          <Link to={`/app/cases/${intake.case.id}`} className="inline-block py-1">
            {t('cases.view')}
          </Link>
        </AlertDescription>
      </Alert>
    );
  }

  const blocked = unsaved
    ? 'intakes.blocked.unsaved'
    : intake.status !== 'cleared'
      ? `intakes.blocked.${intake.status === 'conflict' ? 'conflict' : 'undecided'}`
      : intake.client.email === null
        ? 'intakes.blocked.email'
        : null;

  return (
    <div className="flex flex-col gap-4">
      {open.error && (
        <Alert variant="destructive" className="max-w-prose">
          <AlertDescription>{errorMessage(open.error)}</AlertDescription>
        </Alert>
      )}
      {blocked ? (
        <>
          <p className="max-w-prose">{t(blocked as 'intakes.blocked.undecided')}</p>
          <Button size="lg" disabled className="self-start">
            {t('intakes.openCase')}
          </Button>
        </>
      ) : (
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
          {(data) => <CaseForm intake={intake} lawyers={data} open={open} />}
        </QueryState>
      )}
    </div>
  );
}
