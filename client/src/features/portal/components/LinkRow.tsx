import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

/** A whole row to tap, leading to one part of a case. */
export function LinkRow({
  to,
  title,
  detail,
  badge,
}: {
  to: string;
  title: string;
  detail: string;
  badge?: ReactNode;
}) {
  return (
    <li>
      <Link
        to={to}
        className="flex min-h-16 items-center gap-3 p-4 outline-none focus-visible:ring-3 focus-visible:ring-ring"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="type-subheading text-primary">{title}</span>
          <span className="type-small text-muted-foreground">{detail}</span>
        </span>
        {badge}
        <ChevronRight aria-hidden="true" className="size-5 text-muted-foreground rtl:rotate-180" />
      </Link>
    </li>
  );
}
