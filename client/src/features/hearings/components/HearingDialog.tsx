import type { Hearing } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useCourtDate } from '../when';
import { CancelForm, EditForm, OutcomeForm } from './ChangeForms';
import { HearingActions, type HearingMode } from './HearingActions';
import { HearingFacts } from './HearingFacts';
import { HearingStatusBadge } from './HearingStatusBadge';
import { RescheduleForm } from './RescheduleForm';

const TITLES = {
  view: 'hearings.one',
  move: 'hearings.moveTitle',
  outcome: 'hearings.record',
  edit: 'hearings.edit',
  cancel: 'hearings.cancelTitle',
} as const;

const FORMS = {
  move: RescheduleForm,
  outcome: OutcomeForm,
  edit: EditForm,
  cancel: CancelForm,
};

/** One hearing, and the form for whichever change is being made to it. */
export function HearingDialog({
  hearing,
  mode,
  editable,
  setMode,
  close,
}: {
  hearing: Hearing;
  mode: HearingMode;
  editable: boolean;
  setMode: (mode: HearingMode) => void;
  close: () => void;
}) {
  const { t } = useTranslation();
  const courtDate = useCourtDate();
  const Form = mode === 'view' ? null : FORMS[mode];

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t(TITLES[mode])}</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            {courtDate(hearing.date, hearing.time)} · <bdi>{hearing.caseNumber}</bdi>{' '}
            <bdi>{hearing.caseTitle}</bdi>
          </DialogDescription>
        </DialogHeader>
        {Form ? (
          <Form hearing={hearing} done={close} />
        ) : (
          <div className="flex flex-col items-start gap-4">
            <HearingStatusBadge status={hearing.status} />
            <HearingFacts hearing={hearing} />
            <p className="type-small" dir="auto">
              {hearing.lawyers.map((lawyer) => lawyer.name).join(', ')}
            </p>
            <Link
              to={`/app/cases/${hearing.caseId}?tab=hearings`}
              className="inline-block py-1 text-primary underline underline-offset-4"
            >
              {t('cases.view')}
            </Link>
            {editable && hearing.status === 'scheduled' && (
              <HearingActions hearing={hearing} choose={setMode} />
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
