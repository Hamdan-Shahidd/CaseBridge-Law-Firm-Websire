import { can, type ConflictDecision, type Intake } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useApiErrorMessage } from '@/components/form/errors';
import { TextareaField } from '@/components/form/TextareaField';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { formatDateTime } from '@/lib/dates';
import { useDecide } from '../api/intakes';

/** The Lawyer's "No conflict" or "Conflict found". Others see what was decided. */
export function DecisionPanel({ intake, unsaved }: { intake: Intake; unsaved: boolean }) {
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const errorMessage = useApiErrorMessage();
  const decide = useDecide(intake.id);
  const [note, setNote] = useState(intake.decisionNote);
  const mayDecide = auth.status === 'authenticated' && can(auth.user.role, 'intakes.decide');
  const warnings = intake.hits.filter((hit) => hit.severity === 'warning').length;
  const { conflictCheckedAt: checkedAt, decision } = intake;

  if (!checkedAt) {
    return <p className="text-muted-foreground">{t('intakes.decisionNeedsCheck')}</p>;
  }

  const send = (value: ConflictDecision) =>
    decide.mutate(
      { decision: value, note, checkedAt },
      {
        onSuccess: () => toast.success(t(`intakes.decided.${value}`)),
      },
    );

  return (
    <div className="flex max-w-prose flex-col gap-4">
      {decision ? (
        <Alert
          variant={decision === 'no_conflict' ? 'success' : 'destructive'}
          role="status"
          className="max-w-prose"
        >
          <AlertDescription>
            {t(`intakes.decisionBy.${decision}`, {
              name: intake.decidedByName ?? '',
              date: intake.decidedAt ? formatDateTime(intake.decidedAt, i18n.language) : '',
            })}
            {intake.decisionNote && (
              <span className="block whitespace-pre-line" dir="auto">
                {intake.decisionNote}
              </span>
            )}
          </AlertDescription>
        </Alert>
      ) : (
        <p>{t(mayDecide ? 'intakes.decisionPrompt' : 'intakes.decisionWaiting')}</p>
      )}

      {decide.error && (
        <Alert variant="destructive" className="max-w-prose">
          <AlertDescription>{errorMessage(decide.error)}</AlertDescription>
        </Alert>
      )}

      {mayDecide && (
        <>
          <TextareaField
            label={t('common.optional', { label: t('intakes.note') })}
            description={t('intakes.noteHint')}
            rows={3}
            dir="auto"
            maxLength={1000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <div className="flex flex-wrap gap-3">
            {warnings > 0 ? (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button size="lg" variant="outline" disabled={unsaved || decide.isPending}>
                    {t('intakes.noConflict')}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      {t('intakes.clearTitle', { count: warnings })}
                    </AlertDialogTitle>
                    <AlertDialogDescription>{t('intakes.clearBody')}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                    <AlertDialogAction onClick={() => send('no_conflict')}>
                      {t('intakes.noConflict')}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            ) : (
              <Button
                size="lg"
                disabled={unsaved || decide.isPending}
                onClick={() => send('no_conflict')}
              >
                {t('intakes.noConflict')}
              </Button>
            )}
            <Button
              size="lg"
              variant="destructive-soft"
              disabled={unsaved || decide.isPending}
              onClick={() => send('conflict_found')}
            >
              {t('intakes.conflictFound')}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
