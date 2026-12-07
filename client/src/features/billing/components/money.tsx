import { formatRupees } from '@casebridge/shared';

/** An amount, kept left to right and in figures that line up, on an Urdu page too. */
export function Rupees({ paisa }: { paisa: number }) {
  return (
    <bdi dir="ltr" className="type-figures whitespace-nowrap">
      {formatRupees(paisa)}
    </bdi>
  );
}
