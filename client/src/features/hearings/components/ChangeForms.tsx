import type { Hearing } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useCancelHearing, useRecordOutcome, useUpdateHearing } from '../api/hearings';
import { DetailsForm } from './DetailsForm';
import { ReasonForm } from './ReasonForm';

interface Props {
  hearing: Hearing;
  done: () => void;
}

export function CancelForm({ hearing, done }: Props) {
  const { t } = useTranslation();
  const cancel = useCancelHearing(hearing);
  // As it was when the form opened: a change made meanwhile is refused.
  const [sequence] = useState(hearing.sequence);

  return (
    <ReasonForm
      destructive
      label={t('hearings.reason')}
      hint={t('hearings.cancelReasonHint')}
      submit={t('hearings.confirmCancel')}
      pending={cancel.isPending}
      error={cancel.error}
      onSubmit={(reason) =>
        cancel.mutate(
          { reason, sequence },
          {
            onSuccess: () => {
              toast.success(t('hearings.cancelled'));
              done();
            },
          },
        )
      }
    />
  );
}

export function OutcomeForm({ hearing, done }: Props) {
  const { t } = useTranslation();
  const record = useRecordOutcome(hearing);
  const [sequence] = useState(hearing.sequence);

  return (
    <ReasonForm
      label={t('hearings.outcome')}
      hint={t('hearings.outcomeHint')}
      submit={t('hearings.saveOutcome')}
      pending={record.isPending}
      error={record.error}
      onSubmit={(outcome) =>
        record.mutate(
          { outcome, sequence },
          {
            onSuccess: () => {
              toast.success(t('hearings.outcomeSaved'));
              done();
            },
          },
        )
      }
    />
  );
}

export function EditForm({ hearing, done }: Props) {
  const { t } = useTranslation();
  const update = useUpdateHearing(hearing);

  return (
    <DetailsForm
      withDate={false}
      initial={{
        date: hearing.date,
        time: hearing.time ?? '',
        purpose: hearing.purpose,
        court: hearing.court ?? '',
      }}
      submit={t('intakes.saveChanges')}
      pending={update.isPending}
      error={update.error}
      onSubmit={({ court, purpose }) =>
        update.mutate(
          { court, purpose },
          {
            onSuccess: () => {
              toast.success(t('hearings.saved'));
              done();
            },
          },
        )
      }
    />
  );
}
