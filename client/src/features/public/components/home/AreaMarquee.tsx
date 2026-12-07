import type { PublicPracticeArea } from '@casebridge/shared';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useLocalizedName } from '@/lib/localize';

/**
 * The practice areas as a slow moving band under the hero, with keystone diamonds between them.
 * Each name opens its area. It stops under the pointer or keyboard focus, and for reduced motion.
 * The track holds two equal halves and slides by one; only the first showing of each area is read
 * by screen readers or reached by keyboard. The band runs left to right in every language.
 */
export function AreaMarquee({ areas }: { areas: PublicPracticeArea[] }) {
  const { t } = useTranslation();
  const localize = useLocalizedName();
  if (areas.length === 0) return null;
  // Enough repeats to fill a wide screen.
  const half = Array.from({ length: Math.max(2, Math.ceil(8 / areas.length)) }, () => areas).flat();

  return (
    <nav
      aria-label={t('public.areas.title')}
      dir="ltr"
      className="marquee dark relative overflow-hidden border-t border-metal/60 bg-card py-5 text-foreground sm:py-7"
      style={{ '--marquee-speed': `${half.length * 5}s` } as CSSProperties}
    >
      <ul className="marquee-track flex w-max">
        {[...half, ...half].map((area, index) => {
          const repeat = index >= areas.length;
          return (
            <li
              key={`${area.slug}-${index}`}
              aria-hidden={repeat || undefined}
              className="flex shrink-0 items-center"
            >
              <Link
                to={`/practice-areas/${area.slug}`}
                tabIndex={repeat ? -1 : undefined}
                dir="auto"
                className="px-8 font-display text-3xl font-light whitespace-nowrap italic transition-colors hover:text-metal focus-visible:text-metal sm:text-5xl"
              >
                {localize(area.name)}
              </Link>
              <span aria-hidden="true" className="size-2.5 shrink-0 rotate-45 bg-metal sm:size-3" />
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
