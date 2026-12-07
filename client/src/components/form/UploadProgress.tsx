import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';

/**
 * How much of an upload has left the device. At the end the server still has to check the file, so
 * the words change instead of leaving a full bar looking stuck.
 */
export function UploadProgress({
  fraction,
  name,
  onCancel,
}: {
  fraction: number;
  name: string;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const percent = Math.min(100, Math.round(fraction * 100));
  const label = percent >= 100 ? t('checklist.checking') : t('checklist.sending', { name });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3 type-small">
        <p role="status" className="min-w-0 wrap-anywhere">
          {label}
        </p>
        <span className="type-figures text-muted-foreground" aria-hidden="true">
          {percent}%
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={t('checklist.sending', { name })}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 overflow-hidden rounded-full bg-secondary"
      >
        <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
      {percent < 100 && (
        <Button type="button" variant="outline" className="h-11 self-start" onClick={onCancel}>
          {t('checklist.cancelUpload')}
        </Button>
      )}
    </div>
  );
}
