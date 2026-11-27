/** Managing the public website's content. The API decides who may do what. */
import {
  adminArticleSchema,
  adminLawyerProfileSchema,
  adminPracticeAreaSchema,
  paginatedSchema,
  userSchema,
  type CreateArticle,
  type CreateLawyerProfile,
  type CreatePracticeArea,
} from '@casebridge/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiGet, apiPatch, apiPost } from '@/lib/api';

const base = '/api/v1/admin';
const key = ['admin', 'content'] as const;

export const CONTENT_PAGE_SIZE = 20;

const paging = (page: number) => `page=${page}&limit=${CONTENT_PAGE_SIZE}`;

const areaResponse = z.object({ practiceArea: adminPracticeAreaSchema });
const profileResponse = z.object({ profile: adminLawyerProfileSchema });
const articleResponse = z.object({ article: adminArticleSchema });

/** A change refreshes both the admin lists and what the public pages show. */
function useContentChange<Input, Output>(request: (input: Input) => Promise<Output>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({ queryKey: ['public'] }),
      ]),
  });
}

// ---- Practice areas -------------------------------------------------------------------------

export function useAdminPracticeAreas(page = 1, limit = CONTENT_PAGE_SIZE) {
  return useQuery({
    queryKey: [...key, 'practice-areas', { page, limit }],
    queryFn: () =>
      apiGet(
        `${base}/practice-areas?page=${page}&limit=${limit}`,
        paginatedSchema(adminPracticeAreaSchema),
      ),
    placeholderData: keepPreviousData,
  });
}

export const useSavePracticeArea = (id?: string) =>
  useContentChange(async (input: CreatePracticeArea) => {
    const response = id
      ? await apiPatch(`${base}/practice-areas/${id}`, input, areaResponse)
      : await apiPost(`${base}/practice-areas`, input, areaResponse);
    return response.practiceArea;
  });

export const useSetPracticeAreaActive = () =>
  useContentChange(async ({ id, active }: { id: string; active: boolean }) => {
    const action = active ? 'reactivate' : 'deactivate';
    return (await apiPost(`${base}/practice-areas/${id}/${action}`, {}, areaResponse)).practiceArea;
  });

// ---- Lawyer profiles ------------------------------------------------------------------------

export function useAdminLawyerProfiles(page: number) {
  return useQuery({
    queryKey: [...key, 'lawyer-profiles', { page }],
    queryFn: () =>
      apiGet(`${base}/lawyer-profiles?${paging(page)}`, paginatedSchema(adminLawyerProfileSchema)),
    placeholderData: keepPreviousData,
  });
}

/** Active accounts with the Lawyer role, to choose whose profile to write. */
export function useLawyerAccounts() {
  return useQuery({
    queryKey: [...key, 'lawyer-accounts'],
    queryFn: async () =>
      (
        await apiGet(`${base}/users?role=lawyer&limit=100`, paginatedSchema(userSchema))
      ).items.filter((user) => user.status !== 'deactivated'),
  });
}

export const useSaveLawyerProfile = (id?: string) =>
  useContentChange(async ({ userId, ...input }: CreateLawyerProfile) => {
    const response = id
      ? await apiPatch(`${base}/lawyer-profiles/${id}`, input, profileResponse)
      : await apiPost(`${base}/lawyer-profiles`, { userId, ...input }, profileResponse);
    return response.profile;
  });

export const useSetProfilePublished = () =>
  useContentChange(async ({ id, published }: { id: string; published: boolean }) => {
    const action = published ? 'publish' : 'unpublish';
    return (await apiPost(`${base}/lawyer-profiles/${id}/${action}`, {}, profileResponse)).profile;
  });

// ---- Articles -------------------------------------------------------------------------------

export function useAdminArticles(page: number) {
  return useQuery({
    queryKey: [...key, 'articles', { page }],
    queryFn: () => apiGet(`${base}/articles?${paging(page)}`, paginatedSchema(adminArticleSchema)),
    placeholderData: keepPreviousData,
  });
}

export function useAdminArticle(id: string | undefined) {
  return useQuery({
    queryKey: [...key, 'articles', id],
    queryFn: async () =>
      (await apiGet(`${base}/articles/${encodeURIComponent(id ?? '')}`, articleResponse)).article,
    enabled: id !== undefined,
  });
}

export const useSaveArticle = (id?: string) =>
  useContentChange(async (input: CreateArticle) => {
    const response = id
      ? await apiPatch(`${base}/articles/${id}`, input, articleResponse)
      : await apiPost(`${base}/articles`, input, articleResponse);
    return response.article;
  });

export const useSetArticlePublished = () =>
  useContentChange(async ({ id, published }: { id: string; published: boolean }) => {
    const action = published ? 'publish' : 'unpublish';
    return (await apiPost(`${base}/articles/${id}/${action}`, {}, articleResponse)).article;
  });
