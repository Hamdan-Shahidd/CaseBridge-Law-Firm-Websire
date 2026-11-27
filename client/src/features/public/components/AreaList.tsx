import type { PublicPracticeArea } from '@casebridge/shared';
import { Link } from 'react-router';
import type { ListHeading } from '../headings';
import { useLocalizedName } from '@/lib/localize';
import { firstParagraph } from '../text';

export function AreaList({
  areas,
  heading: Heading = 'h3',
}: {
  areas: PublicPracticeArea[];
  heading?: ListHeading;
}) {
  const localize = useLocalizedName();

  return (
    <ul className="flex flex-col divide-y rounded-xl border bg-card">
      {areas.map((area) => (
        <li key={area.slug} className="flex flex-col gap-1 p-4">
          <Heading className="type-subheading">
            <Link
              to={`/practice-areas/${area.slug}`}
              className="text-primary underline-offset-4 hover:underline"
            >
              {localize(area.name)}
            </Link>
          </Heading>
          <p className="type-body max-w-prose text-muted-foreground" dir="auto">
            {firstParagraph(area.description)}
          </p>
        </li>
      ))}
    </ul>
  );
}
