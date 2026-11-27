/** Read-only data for the public website. No sign-in needed. */
import {
  lawyerCitiesSchema,
  paginatedSchema,
  publicArticleSchema,
  publicArticleSummarySchema,
  publicLawyerSchema,
  publicLawyerSummarySchema,
  publicPracticeAreaSchema,
  type CreateEnquiry,
} from '@casebridge/shared';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { ApiError, apiGet, apiPost } from '@/lib/api';

const base = '/api/v1/public';

/** A missing record is not worth retrying. */
const retry = (count: number, error: Error) =>
  !(error instanceof ApiError && error.status === 404) && count < 1;

export function usePracticeAreas() {
  return useQuery({
    queryKey: ['public', 'practice-areas'],
    queryFn: () =>
      apiGet(`${base}/practice-areas?limit=100`, paginatedSchema(publicPracticeAreaSchema)),
  });
}

export function usePracticeArea(slug: string) {
  return useQuery({
    queryKey: ['public', 'practice-areas', slug],
    queryFn: async () =>
      (
        await apiGet(
          `${base}/practice-areas/${encodeURIComponent(slug)}`,
          z.object({ practiceArea: publicPracticeAreaSchema }),
        )
      ).practiceArea,
    retry,
  });
}

export const LAWYERS_PER_PAGE = 12;

export function useLawyers(filters: { area?: string; city?: string; page?: number }) {
  const { area = '', city = '', page = 1 } = filters;
  const query = new URLSearchParams({
    area,
    city,
    page: String(page),
    limit: `${LAWYERS_PER_PAGE}`,
  });
  return useQuery({
    queryKey: ['public', 'lawyers', { area, city, page }],
    queryFn: () => apiGet(`${base}/lawyers?${query}`, paginatedSchema(publicLawyerSummarySchema)),
    placeholderData: keepPreviousData,
  });
}

export function useLawyerCities() {
  return useQuery({
    queryKey: ['public', 'lawyer-cities'],
    queryFn: async () => (await apiGet(`${base}/lawyer-cities`, lawyerCitiesSchema)).cities,
  });
}

export function useLawyer(slug: string, enabled = true) {
  return useQuery({
    queryKey: ['public', 'lawyers', slug],
    queryFn: async () =>
      (
        await apiGet(
          `${base}/lawyers/${encodeURIComponent(slug)}`,
          z.object({ lawyer: publicLawyerSchema }),
        )
      ).lawyer,
    enabled,
    retry,
  });
}

export function useArticles(page = 1, limit = 10) {
  return useQuery({
    queryKey: ['public', 'articles', { page, limit }],
    queryFn: () =>
      apiGet(
        `${base}/articles?page=${page}&limit=${limit}`,
        paginatedSchema(publicArticleSummarySchema),
      ),
    placeholderData: keepPreviousData,
  });
}

export function useArticle(slug: string) {
  return useQuery({
    queryKey: ['public', 'articles', slug],
    queryFn: async () =>
      (
        await apiGet(
          `${base}/articles/${encodeURIComponent(slug)}`,
          z.object({ article: publicArticleSchema }),
        )
      ).article,
    retry,
  });
}

export function useSendEnquiry() {
  return useMutation({
    mutationFn: (input: CreateEnquiry) => apiPost(`${base}/enquiries`, input),
  });
}
