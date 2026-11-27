import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';

interface Props<T> {
  query: UseQueryResult<T>;
  loadingLabel: string;
  errorMessage: string;
  empty?: { when: (data: T) => boolean; title: string; description: string; action?: ReactNode };
  children: (data: T) => ReactNode;
}

/** The four states every data view has: loading, error, empty and content. */
export function QueryState<T>({ query, loadingLabel, errorMessage, empty, children }: Props<T>) {
  const { t } = useTranslation();

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-3">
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
