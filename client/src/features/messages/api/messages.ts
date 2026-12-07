/** A case's message thread, the same for the firm and the client. */
import { messageResponseSchema, messageSchema, paginatedSchema } from '@casebridge/shared';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { viewed } from '@/features/cases/api/cases';
import { portalKeys } from '@/features/portal/api/portal';
import { apiGet, apiPost, apiUpload, type UploadOptions } from '@/lib/api';
import { followDownloadLink } from '@/lib/download';

export const MESSAGES_PER_PAGE = 20;

const threadKey = (caseId: string) => ['messages', caseId] as const;
const base = (caseId: string) => `/api/v1/cases/${caseId}/messages`;

/** The newest page first; older pages are added when asked for. */
export function useMessages(caseId: string) {
  return useInfiniteQuery({
    queryKey: threadKey(caseId),
    queryFn: ({ pageParam }) =>
      apiGet(
        `${base(caseId)}?page=${pageParam}&limit=${MESSAGES_PER_PAGE}`,
        paginatedSchema(messageSchema),
      ),
    initialPageParam: 1,
    getNextPageParam: ({ page, limit, total }) => (page * limit < total ? page + 1 : undefined),
    ...viewed,
    refetchOnWindowFocus: true,
  });
}

export function useSendMessage(caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ body, files, ...options }: UploadOptions & { body: string; files: File[] }) => {
      const form = new FormData();
      form.set('body', body);
      for (const file of files) form.append('files', file);
      return apiUpload(base(caseId), form, messageResponseSchema, options);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: threadKey(caseId) }),
  });
}

/** Tells the server the thread has been seen. The messages on screen keep their "new" mark. */
export function useMarkRead(caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiPost(`${base(caseId)}/read`, {}, z.object({ read: z.number() })),
    onSuccess: () =>
      Promise.all(
        [portalKeys.one(caseId), portalKeys.cases].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

export function useDownloadAttachment() {
  return useMutation({
    mutationFn: ({ messageId, attachmentId }: { messageId: string; attachmentId: string }) =>
      followDownloadLink(`/api/v1/messages/${messageId}/attachments/${attachmentId}/download-link`),
  });
}
