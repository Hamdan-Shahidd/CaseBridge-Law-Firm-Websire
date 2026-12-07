/** The Admin's FAQ list, which the website assistant answers from. */
import { faqSchema, paginatedSchema, type CreateFaq, type UpdateFaq } from '@casebridge/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiGet, apiPatch, apiPost } from '@/lib/api';

const base = '/api/v1/admin/faqs';
const key = ['faqs'] as const;
const response = z.object({ faq: faqSchema });

export const FAQS_PER_PAGE = 20;

export function useFaqs(page: number) {
  return useQuery({
    queryKey: [...key, page],
    queryFn: () =>
      apiGet(`${base}?page=${page}&limit=${FAQS_PER_PAGE}`, paginatedSchema(faqSchema)),
    placeholderData: keepPreviousData,
  });
}

export function useCreateFaq() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateFaq) => apiPost(base, input, response),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

export function useUpdateFaq(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateFaq) => apiPatch(`${base}/${id}`, input, response),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}
