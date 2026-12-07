import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface Props<T> {
  query: UseQueryResult<T>;
  loadingLabel: string;
  errorMessage: string;
  empty?: { when: (data: T) => boolean; title: string; description: string; action?: ReactNode };
  /**
   * While loading, take a screen's height, so that what follows starts out of sight instead of
   * jumping down when the content arrives. For the first long list on a page.
   */
  fillScreen?: boolean;
  children: (data: T) => ReactNode;
}

/** The four states every data view has: loading, error, empty and content. */
export function QueryState<T>(props: Props<T>) {
  const { query, loadingLabel, errorMessage, empty, fillScreen, children } = props;
  const { t } = useTranslation();

  if (query.isPending) {
    return (
      <div className={cn('flex flex-col gap-3', fillScreen && 'min-h-dvh')}>
        <p role="status" className="sr-only">
          {loadingLabel}
        </p>
        <Skeleton className="h-6 w-3/4" />
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-6 w-2/3" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>{errorMessage}</p>
        <Button variant="outline" onClick={() => void query.refetch()}>
          {t('common.tryAgain')}
        </Button>
      </div>
    );
  }

  if (empty?.when(query.data)) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>{empty.title}</EmptyTitle>
          <EmptyDescription>{empty.description}</EmptyDescription>
        </EmptyHeader>
        {empty.action}
      </Empty>
    );
  }

  return <>{children(query.data)}</>;
}
