import type { PortalCaseDetail } from '@casebridge/shared';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { QueryState } from '@/components/data/QueryState';
import { ApiError } from '@/lib/api';
import { usePageMeta } from '@/lib/seo';
import { usePortalCase } from '../api/portal';
import { BackLink } from '../components/BackLink';

/**
 * What every page about one case shares: a way back, and loading it. The narrow column keeps the
 * pages the same shape on a phone and a desktop.
 */
export function PortalCaseLayout({
  back,
  title,
  children,
}: {
  back: 'cases' | 'case';
  title?: string;
  children: (detail: PortalCaseDetail) => ReactNode;
}) {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const detail = usePortalCase(id);
  usePageMeta({
    title: title ?? detail.data?.case.title ?? t('portal.title'),
    description: t('portal.title'),
    noIndex: true,
  });
  const status = detail.error instanceof ApiError ? detail.error.status : 0;
  const message =
    status === 403
      ? 'portal.noAccess'
      : status === 404 || status === 400
        ? 'portal.notFound'
        : 'portal.caseFailed';

  return (
    <div className="mx-auto flex w-full max-w-prose flex-col gap-5">
      <BackLink
        to={back === 'cases' ? '/portal' : `/portal/cases/${id}`}
        label={t(back === 'cases' ? 'portal.backToCases' : 'portal.backToCase')}
      />
      <QueryState query={detail} loadingLabel={t('portal.caseLoading')} errorMessage={t(message)}>
        {(data) => <>{children(data)}</>}
      </QueryState>
    </div>
  );
}
