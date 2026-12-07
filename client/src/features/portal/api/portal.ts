/** The client's own view of their cases. */
import {
  paginatedSchema,
  portalCaseDetailSchema,
  portalCaseSummarySchema,
} from '@casebridge/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { viewed } from '@/features/cases/api/cases';
import { apiGet } from '@/lib/api';

export const PORTAL_CASES_PER_PAGE = 10;

export const portalKeys = {
  cases: ['portal', 'cases'] as const,
  one: (id: string) => ['portal', 'case', id] as const,
};

export function usePortalCases(page: number) {
  return useQuery({
    queryKey: [...portalKeys.cases, page],
    queryFn: () =>
      apiGet(
        `/api/v1/portal/cases?page=${page}&limit=${PORTAL_CASES_PER_PAGE}`,
        paginatedSchema(portalCaseSummarySchema),
      ),
    placeholderData: keepPreviousData,
  });
}

export function usePortalCase(id: string) {
  return useQuery({
    queryKey: portalKeys.one(id),
    queryFn: () => apiGet(`/api/v1/portal/cases/${id}`, portalCaseDetailSchema),
    ...viewed,
  });
}
