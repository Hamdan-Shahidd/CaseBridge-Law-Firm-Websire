import type { AdminPracticeArea } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PageHeader } from '@/components/content/PageHeader';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { useApiErrorMessage } from '@/components/form/errors';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { usePageMeta } from '@/lib/seo';
import { CONTENT_PAGE_SIZE, useAdminPracticeAreas, useSetPracticeAreaActive } from '../api/admin';
import { PracticeAreaDialog } from '../components/PracticeAreaDialog';

function AreaActions({ area }: { area: AdminPracticeArea }) {
  const { t } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const setActive = useSetPracticeAreaActive();
  const change = (active: boolean) =>
    setActive.mutate(
      { id: area.id, active },
      {
        onSuccess: () =>
          toast.success(
            active
              ? t('content.reactivated', { name: area.name.en })
              : t('content.deactivated', { name: area.name.en }),
          ),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );

  return (
    <div className="flex flex-wrap gap-2">
      <PracticeAreaDialog area={area} />
      {area.isActive ? (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button size="sm" variant="destructive-soft" disabled={setActive.isPending}>
              {t('users.deactivate')}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t('content.areas.confirmTitle', { name: area.name.en })}
              </AlertDialogTitle>
              <AlertDialogDescription>{t('content.areas.confirmBody')}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={() => change(false)}>
                {t('users.deactivate')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : (
        <Button
          size="sm"
          variant="outline"
          disabled={setActive.isPending}
          onClick={() => change(true)}
        >
          {t('users.reactivate')}
        </Button>
      )}
    </div>
  );
}

export function PracticeAreasAdminPage() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const areas = useAdminPracticeAreas(page);
  usePageMeta({
    title: t('content.areas.title'),
    description: t('content.areas.lead'),
    noIndex: true,
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('content.areas.title')} lead={t('content.areas.lead')}>
        <PracticeAreaDialog />
      </PageHeader>
      <QueryState
        query={areas}
        loadingLabel={t('public.areas.loading')}
        errorMessage={t('public.areas.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('public.areas.emptyTitle'),
          description: t('content.areas.empty'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('users.columns.name')}</TableHead>
                  <TableHead>{t('content.slug')}</TableHead>
                  <TableHead>{t('users.columns.status')}</TableHead>
                  <TableHead>{t('users.columns.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((area) => (
                  <TableRow key={area.id}>
                    <TableCell>{area.name.en}</TableCell>
                    <TableCell>
                      <bdi>{area.slug}</bdi>
                    </TableCell>
                    <TableCell>
                      <Badge variant={area.isActive ? 'success' : 'outline'}>
                        {area.isActive ? t('users.status.active') : t('users.status.deactivated')}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <AreaActions area={area} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pagination
              page={data.page}
              total={data.total}
              limit={CONTENT_PAGE_SIZE}
              onChange={setPage}
            />
          </div>
        )}
      </QueryState>
    </div>
  );
}
