import type { ConflictHit, MatchReason } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';

/** Writes a reason as a sentence, with the words it concerns. */
function useReasonText() {
  const { t } = useTranslation();
  return ({ code, words, pairs }: MatchReason) => {
    const sign = code === 'spelling' ? '=' : '≈';
    return t(`intakes.reasons.${code}`, {
      words: words?.join(', ') ?? '',
      pairs: pairs?.map(([a, b]) => `${a} ${sign} ${b}`).join(', ') ?? '',
    });
  };
}

function Hit({ hit }: { hit: ConflictHit }) {
  const { t } = useTranslation();
  const reasonText = useReasonText();
  const warning = hit.severity === 'warning';

  return (
    <li className="flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={warning ? 'warning' : 'secondary'}>
          {t(`intakes.severity.${hit.severity}`)}
        </Badge>
        <Badge variant="outline">{t(`intakes.strength.${hit.strength}`)}</Badge>
      </div>
      <h3 className="type-subheading">
        <bdi>{hit.match.name}</bdi>
        <span className="block type-small font-normal text-muted-foreground">
          {t(`intakes.matchRole.${hit.match.role}`)}
        </span>
      </h3>
      <p>
        {t(`intakes.matches.${hit.subject.role}`)} <bdi>{hit.subject.name}</bdi>
      </p>
      <div>
        <p className="type-small font-medium">{t('intakes.why')}</p>
        <ul className="ms-5 list-disc type-small">
          {hit.reasons.map((reason, index) => (
            <li key={index} dir="auto">
              {reasonText(reason)}
            </li>
          ))}
        </ul>
      </div>
      <p className="type-small text-muted-foreground">
        {hit.match.caseNumbers.length > 0 && (
          <>
            {t('intakes.cases', { numbers: hit.match.caseNumbers.join(', ') })}
            {'. '}
          </>
        )}
        {hit.match.contacts.length > 0 &&
          t('intakes.ask', { names: hit.match.contacts.join(', ') })}
      </p>
    </li>
  );
}

/** What the check found, with the possible conflicts first and why each name matched. */
export function ConflictResults({ hits }: { hits: ConflictHit[] }) {
  const { t } = useTranslation();
  const warnings = hits.filter((hit) => hit.severity === 'warning').length;

  return (
    <div className="flex max-w-prose flex-col gap-3">
      <p role="status" className={warnings > 0 ? 'font-medium text-warning' : 'font-medium'}>
        {hits.length === 0
          ? t('intakes.noHits')
          : warnings > 0
            ? t('intakes.warningCount', { count: warnings })
            : t('intakes.infoOnly', { count: hits.length })}
      </p>
      {hits.length > 0 && (
        <ul
          aria-label={t('intakes.results')}
          className="flex flex-col divide-y rounded-xl border bg-card"
        >
          {hits.map((hit, index) => (
            <Hit key={index} hit={hit} />
          ))}
        </ul>
      )}
    </div>
  );
}
