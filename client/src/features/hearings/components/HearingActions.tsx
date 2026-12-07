import type { Hearing } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { todayInPakistan } from '@/lib/dates';
import { useCourtDate } from '../when';

export type HearingMode = 'view' | 'move' | 'outcome' | 'edit' | 'cancel';

/** What can still be done to a scheduled hearing. */
export function HearingActions({
  hearing,
  choose,
}: {
  hearing: Hearing;
  choose: (mode: HearingMode) => void;
}) {
  const { t } = useTranslation();
  const courtDate = useCourtDate();
  const when = courtDate(hearing.date, hearing.time);
  // An outcome can be recorded from the day of the hearing.
  const due = hearing.date <= todayInPakistan();
  const action = (mode: HearingMode, label: string, name: string) => (
    <Button
      size="sm"
      variant={mode === 'cancel' ? 'destructive-soft' : 'outline'}
      aria-label={name}
      onClick={() => choose(mode)}
    >
      {label}
    </Button>
  );

  return (
    <div className="flex flex-wrap gap-2">
      {action('move', t('hearings.move'), t('hearings.moveNamed', { when }))}
      {due && action('outcome', t('hearings.record'), t('hearings.recordNamed', { when }))}
      {action('edit', t('hearings.edit'), t('hearings.editNamed', { when }))}
      {action('cancel', t('hearings.cancel'), t('hearings.cancelNamed', { when }))}
    </div>
  );
}
