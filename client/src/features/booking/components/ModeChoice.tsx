import type { ConsultationMode } from '@casebridge/shared';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Field, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

/** In person or online, limited to what the lawyer offers. */
export function ModeChoice({
  modes,
  value,
  onChange,
}: {
  modes: ConsultationMode[];
  value: ConsultationMode;
  onChange: (mode: ConsultationMode) => void;
}) {
  const { t } = useTranslation();
  const id = useId();

  return (
    <FieldSet>
      <FieldLegend variant="label">{t('booking.modeLabel')}</FieldLegend>
      <RadioGroup value={value} onValueChange={(next) => onChange(next as ConsultationMode)}>
        {modes.map((mode) => (
          <Field key={mode} orientation="horizontal">
            <RadioGroupItem id={`${id}-${mode}`} value={mode} />
            <FieldLabel htmlFor={`${id}-${mode}`}>{t(`booking.mode.${mode}`)}</FieldLabel>
          </Field>
        ))}
      </RadioGroup>
    </FieldSet>
  );
}
