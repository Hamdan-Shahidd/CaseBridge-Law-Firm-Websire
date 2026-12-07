import { ArrowRightIcon } from 'lucide-react';
import { Link } from 'react-router';
import { BridgeLine } from '@/components/brand/BridgeLine';

/**
 * A section's heading in the manner of the brand guidelines: an italic Fraunces numeral, the
 * title, its Urdu name on the far side, and a bridge line beneath that draws when revealed.
 */
export function SectionHead({
  id,
  number,
  title,
  ur,
  link,
}: {
  id: string;
  number: string;
  title: string;
  /** The section's name in Urdu, shown beside the English as the brand's lockups do. */
  ur?: string;
  link?: { to: string; text: string };
}) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex items-baseline gap-4 sm:gap-6">
          <span
            aria-hidden="true"
            className="font-display text-4xl font-light text-muted-foreground italic sm:text-6xl"
          >
            {number}
          </span>
          <h2 id={id} className="type-heading">
            {title}
          </h2>
        </div>
        <div className="flex items-center gap-6">
          {ur && (
            <span
              aria-hidden="true"
              lang="ur"
              dir="rtl"
              className="ur-echo type-nastaliq hidden text-xl text-muted-foreground sm:inline"
            >
              {ur}
            </span>
          )}
          {link && (
            <Link
              to={link.to}
              className="group/link inline-flex items-center gap-2 py-1 type-small font-medium"
            >
              <span className="link-sweep">{link.text}</span>
              <ArrowRightIcon
                aria-hidden="true"
                className="size-4 transition-transform duration-300 group-hover/link:translate-x-1 rtl:-scale-x-100 rtl:group-hover/link:-translate-x-1"
              />
            </Link>
          )}
        </div>
      </div>
      <BridgeLine />
    </div>
  );
}
