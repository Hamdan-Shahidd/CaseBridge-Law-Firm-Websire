import { can, type CaseDetail } from '@casebridge/shared';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useApiErrorMessage } from '@/components/form/errors';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { useCourtDate } from '@/features/hearings/when';
import { formatDate } from '@/lib/dates';
import { useSetCaseActive } from '../api/cases';
import { AssignDialog } from './AssignDialog';
import { ConfirmButton } from './ConfirmButton';
import { EditCaseDialog } from './EditCaseDialog';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 wrap-anywhere">{children}</dd>
    </>
  );
}

const names = (people: { id: string; name: string }[]) =>
  people.map((person) => (
    <span key={person.id} className="block" dir="auto">
      {person.name}
    </span>
  ));

function Details({ record }: { record: CaseDetail }) {
  const { t, i18n } = useTranslation();
  const courtDate = useCourtDate();
  const none = <span className="text-muted-foreground">{t('cases.notRecorded')}</span>;
  const value = (text: string | null) => (text ? <bdi>{text}</bdi> : none);

  return (
    <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-3">
      <Row label={t('cases.fields.caseNumber')}>
        <bdi>{record.caseNumber}</bdi>
      </Row>
      <Row label={t('cases.fields.courtCaseNumber')}>{value(record.courtCaseNumber)}</Row>
      <Row label={t('intakes.caseType')}>{t(`enquiryTypes.${record.type}`)}</Row>
      <Row label={t('intakes.court')}>{value(record.court)}</Row>
      <Row label={t('cases.fields.judge')}>{value(record.judge)}</Row>
      <Row label={t('hearings.next.label')}>
        {record.nextHearing ? (
          <>
            {courtDate(record.nextHearing.date, record.nextHearing.time)}
            {record.nextHearing.court && (
              <span className="block type-small text-muted-foreground" dir="auto">
                {record.nextHearing.court}
              </span>
            )}
          </>
        ) : (
          <span className="text-muted-foreground">{t('hearings.noneComing')}</span>
        )}
      </Row>
      <Row label={t('cases.fields.opened')}>{formatDate(record.openedAt, i18n.language)}</Row>
      {record.closedAt && (
        <Row label={t('cases.fields.closed')}>{formatDate(record.closedAt, i18n.language)}</Row>
      )}
      <Row label={t('cases.fields.clients')}>{names(record.clients)}</Row>
      <Row label={t('intakes.assigned')}>{names(record.lawyers)}</Row>
      <Row label={t('intakes.opposing')}>
        {record.opposingParties.length === 0
          ? none
          : record.opposingParties.map((party, index) => (
              <span key={`${index}-${party.name}`} className="block" dir="auto">
                {party.name}
                {party.aliases.length > 0 && (
                  <span className="block type-small text-muted-foreground">
                    {party.aliases.join(', ')}
                  </span>
                )}
              </span>
            ))}
      </Row>
    </dl>
  );
}

export function OverviewTab({ record }: { record: CaseDetail }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const errorMessage = useApiErrorMessage();
  const setActive = useSetCaseActive(record.id);
  const role = auth.status === 'authenticated' ? auth.user.role : 'client';
  const editable = record.isActive && can(role, 'cases.write');
  const assignable = record.isActive && can(role, 'cases.assign');

  const change = (active: boolean) =>
    setActive.mutate(active, {
      onSuccess: () => toast.success(t(active ? 'cases.reactivated' : 'cases.deactivated')),
      onError: (error) => toast.error(errorMessage(error)),
    });

  return (
    <div className="flex max-w-prose flex-col gap-8 type-body">
      {(editable || assignable) && (
        <div className="flex flex-wrap gap-3">
          {editable && <EditCaseDialog record={record} />}
          {assignable && <AssignDialog record={record} />}
        </div>
      )}
      <Details record={record} />
      {can(role, 'cases.deactivate') &&
        (record.isActive ? (
          <ConfirmButton
            className="self-start"
            label={t('cases.deactivate')}
            title={t('cases.deactivateTitle', { number: record.caseNumber })}
            body={t('cases.deactivateBody')}
            confirm={t('cases.deactivate')}
            disabled={setActive.isPending}
            onConfirm={() => change(false)}
          />
        ) : (
          <Button
            className="self-start"
            disabled={setActive.isPending}
            onClick={() => change(true)}
          >
            {t('cases.reactivate')}
          </Button>
        ))}
    </div>
  );
}
