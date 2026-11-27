import type { PublicLawyerSummary } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { ListHeading } from '../headings';
import { Badge } from '@/components/ui/badge';
import { useLocalizedName } from '@/lib/localize';

/** Lawyers as plain rows, in name order: no ranking and no featured people. */
export function LawyerList({
  lawyers,
  heading: Heading = 'h3',
}: {
  lawyers: PublicLawyerSummary[];
  heading?: ListHeading;
}) {
  const { t } = useTranslation();
  const localize = useLocalizedName();

  return (
    <ul className="flex flex-col divide-y rounded-xl border bg-card">
      {lawyers.map((lawyer) => (
        <li key={lawyer.slug} className="flex flex-col gap-2 p-4">
          <Heading className="type-subheading" dir="auto">
            <Link
              to={`/lawyers/${lawyer.slug}`}
              className="text-primary underline-offset-4 hover:underline"
            >
              {lawyer.name}
            </Link>
          </Heading>
          <p className="type-small text-muted-foreground">
            {lawyer.city}
            {lawyer.languages.length > 0 && (
              <>
                {'. '}
                {t('lawyers.speaks', { languages: lawyer.languages.join(', ') })}
              </>
            )}
          </p>
          {lawyer.practiceAreas.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label={t('lawyers.areas')}>
              {lawyer.practiceAreas.map((area) => (
                <li key={area.slug}>
                  <Badge variant="secondary">{localize(area.name)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
