/** Email templates, the delivery log and the activity log. All Admin only. */
import {
  auditEntrySchema,
  auditFiltersSchema,
  deliverySchema,
  emailTemplateResponseSchema,
  emailTemplatesSchema,
  paginatedSchema,
  type UpdateTemplateInput,
} from '@casebridge/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiGet, apiPost, apiPut } from '@/lib/api';

export const LOG_PER_PAGE = 25;
const templates = '/api/v1/admin/email-templates';

export function useTemplates() {
  return useQuery({
    queryKey: ['admin', 'templates'],
    queryFn: () => apiGet(templates, emailTemplatesSchema),
  });
}

export function useTemplateChange() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin', 'templates'] });
  const save = useMutation({
    mutationFn: ({ key, content }: { key: string; content: UpdateTemplateInput }) =>
      apiPut(`${templates}/${key}`, content, emailTemplateResponseSchema),
    onSuccess: refresh,
  });
  const reset = useMutation({
    mutationFn: (key: string) =>
      apiPost(`${templates}/${key}/reset`, {}, emailTemplateResponseSchema),
    onSuccess: refresh,
  });
  return { save, reset };
}

/** Filters as the page holds them: empty means "any". */
function queryString(filters: Record<string, string>, page: number) {
  const query = new URLSearchParams({ page: String(page), limit: String(LOG_PER_PAGE) });
  for (const [name, value] of Object.entries(filters)) if (value) query.set(name, value);
  return query.toString();
}

export function useDeliveries(filters: { status: string; type: string }, page: number) {
  return useQuery({
    queryKey: ['admin', 'deliveries', filters, page],
    queryFn: () =>
      apiGet(
        `/api/v1/admin/notifications?${queryString(filters, page)}`,
        paginatedSchema(deliverySchema),
      ),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
}

export function useRetryDelivery() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiPost(`/api/v1/admin/notifications/${id}/retry`, {}, z.object({ queued: z.boolean() })),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['admin', 'deliveries'] }),
  });
}

export interface AuditFilterValues extends Record<string, string> {
  userId: string;
  entity: string;
  action: string;
  from: string;
  to: string;
  caseNumber: string;
}

export function useAuditLog(filters: AuditFilterValues, page: number) {
  return useQuery({
    queryKey: ['admin', 'audit', filters, page],
    queryFn: () =>
      apiGet(
        `/api/v1/admin/audit-logs?${queryString(filters, page)}`,
        paginatedSchema(auditEntrySchema),
      ),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
}

export function useAuditFilters() {
  return useQuery({
    queryKey: ['admin', 'audit-filters'],
    queryFn: () => apiGet('/api/v1/admin/audit-logs/filters', auditFiltersSchema),
  });
}
