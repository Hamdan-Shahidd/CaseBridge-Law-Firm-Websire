/** Document requests, from the firm's side and the client's. */
import {
  documentRequestResponseSchema,
  documentRequestSchema,
  paginatedSchema,
  portalDocumentRequestResponseSchema,
  portalDocumentRequestSchema,
  type CreateDocumentRequest,
  type ReviewChecklistItem,
} from '@casebridge/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { caseKeys, viewed } from '@/features/cases/api/cases';
import { portalKeys } from '@/features/portal/api/portal';
import { apiGet, apiPatch, apiPost, apiUpload, type UploadOptions } from '@/lib/api';

export const REQUESTS_PER_PAGE = 20;

const keys = {
  team: (caseId: string) => ['checklist', 'team', caseId] as const,
  portal: (caseId: string) => ['checklist', 'portal', caseId] as const,
};

const paged = (page: number) => `page=${page}&limit=${REQUESTS_PER_PAGE}`;

/**
 * The other side changes these, so they are fetched again on returning to the window: that is how
 * someone sees what happened while they were away.
 */
const shared = { ...viewed, refetchOnWindowFocus: true } as const;

export function useDocumentRequests(caseId: string, page: number) {
  return useQuery({
    queryKey: [...keys.team(caseId), page],
    queryFn: () =>
      apiGet(
        `/api/v1/cases/${caseId}/document-requests?${paged(page)}`,
        paginatedSchema(documentRequestSchema),
      ),
    placeholderData: keepPreviousData,
    ...shared,
  });
}

export function usePortalChecklist(caseId: string, page: number) {
  return useQuery({
    queryKey: [...keys.portal(caseId), page],
    queryFn: () =>
      apiGet(
        `/api/v1/portal/cases/${caseId}/checklist?${paged(page)}`,
        paginatedSchema(portalDocumentRequestSchema),
      ),
    placeholderData: keepPreviousData,
    ...shared,
  });
}

export function useCreateRequest(caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateDocumentRequest) =>
      apiPost(`/api/v1/cases/${caseId}/document-requests`, input, documentRequestResponseSchema),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.team(caseId) }),
  });
}

interface Review {
  requestId: string;
  itemId: string;
  review: ReviewChecklistItem;
}

export function useReviewItem(caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, itemId, review }: Review) =>
      apiPatch(
        `/api/v1/document-requests/${requestId}/items/${itemId}`,
        review,
        z.object({ request: documentRequestSchema.nullable() }),
      ),
    // Whatever happened, show the item as it is now: after a refusal it has usually changed.
    onSettled: () =>
      Promise.all(
        [keys.team(caseId), caseKeys.documents(caseId)].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

type Submission = UploadOptions & { requestId: string; itemId: string; file: File };

export function useSubmitItem(caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, itemId, file, ...options }: Submission) => {
      const form = new FormData();
      form.set('file', file);
      return apiUpload(
        `/api/v1/portal/document-requests/${requestId}/items/${itemId}/file`,
        form,
        portalDocumentRequestResponseSchema,
        options,
      );
    },
    // Not "done" until the list shows the new state, so the button never offers a stale action.
    onSettled: () =>
      Promise.all(
        [keys.portal(caseId), portalKeys.one(caseId), portalKeys.cases].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}
