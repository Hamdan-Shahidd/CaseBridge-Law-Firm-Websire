import type { AdminLawyerProfile } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PageHeader } from '@/components/content/PageHeader';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { useApiErrorMessage } from '@/components/form/errors';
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
import { CONTENT_PAGE_SIZE, useAdminLawyerProfiles, useSetProfilePublished } from '../api/admin';
import { LawyerProfileDialog } from '../components/LawyerProfileDialog';

function ProfileStatus({ profile }: { profile: AdminLawyerProfile }) {
  const { t } = useTranslation();
  if (!profile.userActive) {
    return <Badge variant="warning">{t('content.lawyers.accountOff')}</Badge>;
  }
  return (
    <Badge variant={profile.isPublished ? 'success' : 'outline'}>
      {profile.isPublished ? t('content.status.published') : t('content.status.draft')}
    </Badge>
  );
}

function ProfileActions({ profile }: { profile: AdminLawyerProfile }) {
  const { t } = useTranslation();
  const errorMessage = useApiErrorMessage();
  const setPublished = useSetProfilePublished();

  return (
    <div className="flex flex-wrap gap-2">
      <LawyerProfileDialog profile={profile} />
      <Button
        size="sm"
        variant="outline"
        disabled={setPublished.isPending}
        onClick={() =>
          setPublished.mutate(
            { id: profile.id, published: !profile.isPublished },
            {
              onSuccess: (saved) =>
                toast.success(
                  saved.isPublished
                    ? t('content.published', { name: saved.name })
                    : t('content.unpublished', { name: saved.name }),
                ),
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      >
        {profile.isPublished ? t('content.unpublish') : t('content.publish')}
      </Button>
    </div>
  );
}

export function LawyerProfilesPage() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const profiles = useAdminLawyerProfiles(page);
  usePageMeta({
    title: t('content.lawyers.title'),
    description: t('content.lawyers.lead'),
    noIndex: true,
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('content.lawyers.title')} lead={t('content.lawyers.lead')}>
        <LawyerProfileDialog />
      </PageHeader>
      <QueryState
        query={profiles}
        loadingLabel={t('lawyers.loading')}
        errorMessage={t('lawyers.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('lawyers.emptyTitle'),
          description: t('content.lawyers.empty'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('users.columns.name')}</TableHead>
                  <TableHead>{t('lawyers.cityFilter')}</TableHead>
                  <TableHead>{t('users.columns.status')}</TableHead>
                  <TableHead>{t('users.columns.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((profile) => (
                  <TableRow key={profile.id}>
                    <TableCell dir="auto">{profile.name}</TableCell>
                    <TableCell dir="auto">{profile.city}</TableCell>
                    <TableCell>
                      <ProfileStatus profile={profile} />
                    </TableCell>
                    <TableCell>
                      <ProfileActions profile={profile} />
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
