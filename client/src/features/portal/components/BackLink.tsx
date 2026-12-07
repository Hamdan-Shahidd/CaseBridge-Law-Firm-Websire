import { ChevronLeft } from 'lucide-react';
import { Link } from 'react-router';

export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="-ms-1 flex min-h-11 items-center gap-1 self-start text-primary">
      <ChevronLeft aria-hidden="true" className="size-5 rtl:rotate-180" />
      <span className="underline underline-offset-4">{label}</span>
    </Link>
  );
}
