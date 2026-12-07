/** A case's documents. Files are fetched through short-lived links, asked for at the moment. */
import {
  documentResponseSchema,
  documentSchema,
  paginatedSchema,
  type DocumentFolder,
  type DocumentVisibility,
} from '@casebridge/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiGet, apiPatch, apiPost } from '@/lib/api';
import { followDownloadLink } from '@/lib/download';
import { caseKeys, viewed } from './cases';

export const DOCUMENTS_PER_PAGE = 50;
export const VERSIONS_PER_PAGE = 20;

const base = '/api/v1/documents';

export function useDocuments(caseId: string, page: number) {
  return useQuery({
    queryKey: [...caseKeys.documents(caseId), 'current', page],
    queryFn: () =>
      apiGet(
        `/api/v1/cases/${caseId}/documents?page=${page}&limit=${DOCUMENTS_PER_PAGE}`,
        paginatedSchema(documentSchema),
      ),
    placeholderData: keepPreviousData,
    ...viewed,
  });
}

export function useVersions(caseId: string, documentId: string, page: number) {
  return useQuery({
    queryKey: [...caseKeys.documents(caseId), 'versions', documentId, page],
    queryFn: () =>
      apiGet(
        `${base}/${documentId}/versions?page=${page}&limit=${VERSIONS_PER_PAGE}`,
        paginatedSchema(documentSchema),
      ),
    placeholderData: keepPreviousData,
    ...viewed,
  });
}

/** After a change to documents, the lists and the timeline are fetched again. */
function useDocumentChange<Input>(caseId: string, mutationFn: (input: Input) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () =>
      Promise.all(
        [caseKeys.documents(caseId), caseKeys.timeline(caseId)].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

export const useUploadDocument = (caseId: string) =>
  useDocumentChange(
    caseId,
    (input: { file: File; folder: DocumentFolder; visibility: DocumentVisibility }) => {
      const form = new FormData();
      form.set('folder', input.folder);
      form.set('visibility', input.visibility);
      form.set('file', input.file);
      return apiPost(`/api/v1/cases/${caseId}/documents`, form, documentResponseSchema);
    },
  );

export const useAddVersion = (caseId: string) =>
  useDocumentChange(caseId, (input: { id: string; file: File }) => {
    const form = new FormData();
    form.set('file', input.file);
    return apiPost(`${base}/${input.id}/versions`, form, documentResponseSchema);
  });

export const useSetVisibility = (caseId: string) =>
  useDocumentChange(caseId, (input: { id: string; visibility: DocumentVisibility }) =>
    apiPatch(`${base}/${input.id}`, { visibility: input.visibility }, documentResponseSchema),
  );

export const useRemoveDocument = (caseId: string) =>
  useDocumentChange(caseId, (id: string) =>
    apiPost(`${base}/${id}/deactivate`, {}, z.object({ deactivated: z.boolean() })),
  );

export function useDownload() {
  return useMutation({
    mutationFn: (id: string) => followDownloadLink(`${base}/${id}/download-link`),
  });
}
