import type { PublicLawyerSummary } from '@casebridge/shared';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useLocalizedName } from '@/lib/localize';
import { useReveal } from '@/lib/motion';
import type { ListHeading } from '../headings';
import { initialsOf } from '../text';

/**
 * Lawyers as a grid of plain cards, in name order: no ranking, no featured people, no claims.
 * Each has a monogram tile in the brand metal.
 */
export function LawyerList({
  lawyers,
  heading: Heading = 'h3',
}: {
  lawyers: PublicLawyerSummary[];
  heading?: ListHeading;
}) {
  const { t } = useTranslation();
  const localize = useLocalizedName();
  const reveal = useReveal<HTMLUListElement>();

  return (
    <ul {...reveal} className="grid gap-px bg-foreground/15 sm:grid-cols-2 lg:grid-cols-4">
      {lawyers.map((lawyer, index) => (
        <li
          key={lawyer.slug}
          data-stagger
          style={{ '--i': index } as CSSProperties}
          // The name is the link, and its ::after covers the card, so the whole card is clickable
          // while a screen reader hears only the name.
          className="group relative flex flex-col gap-5 bg-background p-5 transition-colors duration-500 hover:bg-card has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring has-[a:focus-visible]:ring-inset"
        >
          <div className="dark relative aspect-[4/3] overflow-hidden bg-background lg:aspect-[4/5]">
            <div className="flex size-full items-center justify-center">
              <span
                aria-hidden="true"
                dir="auto"
                className="font-display text-7xl font-light text-metal transition-transform duration-1000 ease-[var(--ease-bridge)] group-hover:scale-110"
              >
                {initialsOf(lawyer.name)}
              </span>
            </div>
            <span
              aria-hidden="true"
              className="lattice pointer-events-none absolute inset-x-0 bottom-0 h-1/3 text-metal opacity-15 [mask-image:linear-gradient(to_top,black,transparent)]"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Heading className="type-subheading" dir="auto">
              <Link
                to={`/lawyers/${lawyer.slug}`}
                className="link-sweep outline-none after:absolute after:inset-0"
              >
                {lawyer.name}
              </Link>
            </Heading>
            <p className="type-small text-muted-foreground">
              {lawyer.city}
              {lawyer.languages.length > 0 && (
                <>
                  {' · '}
                  {t('lawyers.speaks', { languages: lawyer.languages.join(', ') })}
                </>
              )}
            </p>
            {lawyer.practiceAreas.length > 0 && (
              <ul
                className="flex flex-wrap gap-x-3 gap-y-1 type-label text-muted-foreground"
                aria-label={t('lawyers.areas')}
              >
                {lawyer.practiceAreas.map((area) => (
                  <li key={area.slug}>{localize(area.name)}</li>
                ))}
              </ul>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
