import type { Intake } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { NotFoundPage } from '@/app/NotFoundPage';
import { PageHeader } from '@/components/content/PageHeader';
import { QueryState } from '@/components/data/QueryState';
import { useApiErrorMessage } from '@/components/form/errors';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/dates';
import { usePageMeta } from '@/lib/seo';
import { useIntake, useRunCheck, useUpdateIntake } from '../api/intakes';
import { ConflictResults } from '../components/ConflictResults';
import { DecisionPanel } from '../components/DecisionPanel';
import { IntakeForm } from '../components/IntakeForm';
import { IntakeStatusBadge } from '../components/IntakeStatusBadge';
import { OpenCasePanel } from '../components/OpenCasePanel';
import { valuesOf } from '../values';

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="type-heading">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** The record of an opened intake, which can no longer change. */
function Facts({ intake }: { intake: Intake }) {
  const { t } = useTranslation();
  const rows: [string, string][] = [
    [t('intakes.clientName'), intake.client.name],
    [t('intakes.caseType'), t(`enquiryTypes.${intake.caseType}`)],
    [t('intakes.opposing'), intake.opposingParties.map((p) => p.name).join(', ')],
    [t('intakes.facts'), intake.facts],
  ];
  return (
    <dl className="flex max-w-prose flex-col gap-3 rounded-xl border bg-card p-4">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="type-small text-muted-foreground">{label}</dt>
          <dd className="whitespace-pre-line wrap-anywhere" dir="auto">
            {value || t('availability.none')}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Record({ intake }: { intake: Intake }) {
  const { t, i18n } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const update = useUpdateIntake(intake.id);
  const check = useRunCheck(intake.id);
  const [unsaved, setUnsaved] = useState(false);
  const opened = intake.status === 'opened';
  // A save gives the form new starting values, so it is built again.
  const [version, setVersion] = useState(0);

  return (
    <div className="flex flex-col gap-10">
      <PageHeader
        title={intake.client.name}
        lead={t(`intakes.from.${intake.source.type}`, {
          name: intake.createdByName ?? '',
          date: formatDateTime(intake.createdAt, i18n.language),
        })}
      >
        <IntakeStatusBadge status={intake.status} />
      </PageHeader>

      <Section id="details" title={t('intakes.details')}>
        {opened ? (
          <Facts intake={intake} />
        ) : (
          <div className="flex max-w-prose flex-col gap-4">
            {intake.conflictCheckedAt && (
              <Alert variant="info" role="note">
                <AlertDescription>{t('intakes.changeClears')}</AlertDescription>
              </Alert>
            )}
            <IntakeForm
              key={version}
              defaultValues={valuesOf(intake)}
              submitLabel={t('intakes.saveChanges')}
              saving={update.isPending}
              error={update.error}
              onDirtyChange={setUnsaved}
              onSave={(values, onError) =>
                update.mutate(values, {
                  onSuccess: () => {
                    toast.success(t('intakes.saved'));
                    setVersion((current) => current + 1);
                  },
                  onError,
                })
              }
            />
          </div>
        )}
      </Section>

      <Section id="check" title={t('intakes.checkTitle')}>
        {!opened && (
          <div className="flex flex-col items-start gap-2">
            {unsaved && <p className="type-small text-warning">{t('intakes.blocked.unsaved')}</p>}
            {check.error && (
              <Alert variant="destructive" className="max-w-prose">
                <AlertDescription>{errorMessage(check.error)}</AlertDescription>
              </Alert>
            )}
            <Button
              size="lg"
              variant={intake.conflictCheckedAt ? 'outline' : 'default'}
              disabled={unsaved || check.isPending}
              onClick={() => check.mutate()}
            >
              {check.isPending && <Spinner />}
              {intake.conflictCheckedAt ? t('intakes.runAgain') : t('intakes.runCheck')}
            </Button>
          </div>
        )}
        {intake.conflictCheckedAt ? (
          <>
            <p className="type-small text-muted-foreground">
              {t('intakes.checkedAt', {
                date: formatDateTime(intake.conflictCheckedAt, i18n.language),
              })}
            </p>
            <ConflictResults hits={intake.hits} />
          </>
        ) : (
          <p className="max-w-prose text-muted-foreground">{t('intakes.checkIntro')}</p>
        )}
      </Section>

      <Section id="decision" title={t('intakes.decisionTitle')}>
        {opened ? (
          <p>
            {t('intakes.decisionBy.no_conflict', {
              name: intake.decidedByName ?? '',
              date: intake.decidedAt ? formatDateTime(intake.decidedAt, i18n.language) : '',
            })}{' '}
            <span dir="auto">{intake.decisionNote}</span>
          </p>
        ) : (
          // A new check starts the Lawyer's note afresh.
          <DecisionPanel
            key={intake.conflictCheckedAt ?? 'unchecked'}
            intake={intake}
            unsaved={unsaved}
          />
        )}
      </Section>

      <Section id="open" title={t('intakes.openTitle')}>
        <OpenCasePanel intake={intake} unsaved={unsaved} />
      </Section>

      <Link to="/app/intakes" className="self-start py-1 type-small text-primary underline">
        {t('intakes.back')}
      </Link>
    </div>
  );
}

export function IntakePage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const intake = useIntake(id);
  usePageMeta({ title: t('intakes.title'), description: t('intakes.lead'), noIndex: true });

  if (intake.error instanceof ApiError && intake.error.status === 404) return <NotFoundPage />;

  return (
    <QueryState
      query={intake}
      loadingLabel={t('intakes.loading')}
      errorMessage={t('intakes.loadFailed')}
    >
      {(data) => <Record key={data.id} intake={data} />}
    </QueryState>
  );
}
