import type { ReactNode } from 'react';

/** A page's title, with an optional one-sentence summary and actions. */
export function PageHeader({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: string;
  children?: ReactNode;
}) {
  return (
    <header className="flex max-w-prose flex-col items-start gap-3">
      <h1 className="type-title" dir="auto">
        {title}
      </h1>
      {lead && <p className="type-lead text-muted-foreground">{lead}</p>}
      {children}
    </header>
  );
}
