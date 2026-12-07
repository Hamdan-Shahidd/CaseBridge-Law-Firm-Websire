/** First drafts of case documents (G3). Lawyers only; the API checks the case too. */
import {
  draftSchema,
  draftSummarySchema,
  paginatedSchema,
  type CreateDraft,
  type Draft,
  type UpdateDraft,
} from '@casebridge/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiBlob, apiGet, apiPatch, apiPost } from '@/lib/api';
import { saveFile } from '@/lib/download';

const response = z.object({ draft: draftSchema });
const listKey = (caseId: string) => ['drafts', 'case', caseId] as const;
const oneKey = (id: string) => ['drafts', 'one', id] as const;

export const DRAFTS_PER_PAGE = 20;

export function useDrafts(caseId: string, page: number) {
  return useQuery({
    queryKey: [...listKey(caseId), page],
    queryFn: () =>
      apiGet(
        `/api/v1/cases/${caseId}/drafts?page=${page}&limit=${DRAFTS_PER_PAGE}`,
        paginatedSchema(draftSummarySchema),
      ),
    placeholderData: keepPreviousData,
  });
}

/** One draft. Opening it is recorded, and a refetch must not replace what is being typed. */
export function useDraft(id: string) {
  return useQuery({
    queryKey: oneKey(id),
    queryFn: async () => (await apiGet(`/api/v1/drafts/${id}`, response)).draft,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
}

export function useCreateDraft(caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateDraft) =>
      (await apiPost(`/api/v1/cases/${caseId}/drafts`, input, response)).draft,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: listKey(caseId) }),
  });
}

/** Save, approve and share all answer with the draft as it now stands. */
function useDraftChange<T>(id: string, call: (input: T) => Promise<{ draft: Draft }>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: T) => (await call(input)).draft,
    onSuccess: (draft) => {
      queryClient.setQueryData(oneKey(id), draft);
      return queryClient.invalidateQueries({ queryKey: listKey(draft.caseId) });
    },
  });
}

export const useSaveDraft = (id: string) =>
  useDraftChange(id, (input: UpdateDraft) => apiPatch(`/api/v1/drafts/${id}`, input, response));

export const useApproveDraft = (id: string) =>
  useDraftChange(id, () => apiPost(`/api/v1/drafts/${id}/approve`, {}, response));

export const useShareDraft = (id: string) =>
  useDraftChange(id, () => apiPost(`/api/v1/drafts/${id}/share`, {}, response));

export function useDownloadDraft(id: string) {
  return useMutation({
    mutationFn: async (title: string) =>
      saveFile(await apiBlob(`/api/v1/drafts/${id}/docx`), `${title}.docx`),
  });
}
