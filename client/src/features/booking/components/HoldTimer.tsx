import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { formatCountdown, useCountdown } from '../useCountdown';

const WARNING_SECONDS = 120;

/**
 * The visible countdown of a held time. Screen readers are told only twice, when two minutes
 * remain and when it ends, so the clock does not interrupt typing.
 */
export function HoldTimer({ deadline, onExpire }: { deadline: number; onExpire: () => void }) {
  const { t } = useTranslation();
  const seconds = useCountdown(deadline);
  const expired = useRef(false);

  useEffect(() => {
    if (seconds === 0 && !expired.current) {
      expired.current = true;
      onExpire();
    }
  }, [seconds, onExpire]);

  const ending = seconds <= WARNING_SECONDS;

  return (
    <>
      <Alert variant={ending ? 'warning' : 'info'} role="presentation" className="max-w-prose">
        <AlertDescription>
          <span role="timer" className="type-figures">
            {t('booking.held', { time: formatCountdown(seconds) })}
          </span>
        </AlertDescription>
      </Alert>
      <p role="status" className="sr-only">
        {ending ? t('booking.endingSoon') : ''}
      </p>
    </>
  );
}
