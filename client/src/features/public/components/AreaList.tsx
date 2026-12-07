import type { PublicPracticeArea } from '@casebridge/shared';
import { ArrowUpRightIcon } from 'lucide-react';
import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { useLocalizedName } from '@/lib/localize';
import { useReveal } from '@/lib/motion';
import type { ListHeading } from '../headings';
import { firstParagraph } from '../text';

/**
 * Practice areas as an editorial index: a numeral, the name in Fraunces, the first paragraph.
 * Under the pointer a Dark Grey field sweeps in from the start of the line.
 */
export function AreaList({
  areas,
  heading: Heading = 'h3',
}: {
  areas: PublicPracticeArea[];
  heading?: ListHeading;
}) {
  const localize = useLocalizedName();
  const reveal = useReveal<HTMLUListElement>();

  return (
    <ul {...reveal} className="flex flex-col border-t border-foreground/15">
      {areas.map((area, index) => (
        <li
          key={area.slug}
          data-stagger
          style={{ '--i': index } as CSSProperties}
          // The name is the link, and its ::after covers the row, so the whole row is clickable
          // while a screen reader hears only the name.
          className="group relative isolate grid grid-cols-[2.5rem_1fr_auto] items-start gap-x-4 gap-y-2 overflow-hidden border-b border-foreground/15 px-2 py-7 sm:grid-cols-[4rem_minmax(0,18rem)_1fr_auto] sm:gap-x-8 sm:px-4 sm:py-9"
        >
          <span
            aria-hidden="true"
            className="absolute inset-0 -z-10 origin-left scale-x-0 bg-primary transition-transform duration-700 ease-[var(--ease-bridge)] group-hover:scale-x-100 group-has-[a:focus-visible]:scale-x-100 rtl:origin-right"
          />
          <span
            aria-hidden="true"
            className="pt-1 font-display text-lg text-muted-foreground italic transition-colors duration-500 group-hover:text-primary-foreground/70 group-has-[a:focus-visible]:text-primary-foreground/70 sm:text-xl"
          >
            {String(index + 1).padStart(2, '0')}
          </span>
          <Heading className="type-subheading text-[1.4rem] transition-colors duration-500 group-hover:text-primary-foreground group-has-[a:focus-visible]:text-primary-foreground sm:text-[1.75rem]">
            <Link
              to={`/practice-areas/${area.slug}`}
              className="outline-none after:absolute after:inset-0 after:z-10"
            >
              {localize(area.name)}
            </Link>
          </Heading>
          <p
            className="col-start-2 type-body text-muted-foreground transition-colors duration-500 group-hover:text-primary-foreground/80 group-has-[a:focus-visible]:text-primary-foreground/80 sm:col-start-3 sm:row-start-1 sm:pt-1"
            dir="auto"
          >
            {firstParagraph(area.description)}
          </p>
          <ArrowUpRightIcon
            aria-hidden="true"
            className="col-start-3 row-start-1 size-6 text-foreground transition-all duration-500 group-hover:rotate-45 group-hover:text-primary-foreground group-has-[a:focus-visible]:text-primary-foreground sm:col-start-4 rtl:-scale-x-100"
          />
        </li>
      ))}
    </ul>
  );
}
