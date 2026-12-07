/** Time, fee agreements and invoices (G6). The API limits each to the cases a person may reach. */
import {
  feeAgreementResponseSchema,
  invoiceResponseSchema,
  invoiceSchema,
  paginatedSchema,
  timeEntrySchema,
  type CreateFeeAgreement,
  type CreateInvoiceInput,
  type InvoiceStatus,
  type TimeEntryInput,
} from '@casebridge/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiBlob, apiGet, apiPost, apiPut } from '@/lib/api';
import { saveFile } from '@/lib/download';

export const BILLING_PAGE_SIZE = 20;

const key = ['billing'] as const;
const entryResponse = z.object({ entry: timeEntrySchema });
const invoicePage = paginatedSchema(invoiceSchema);

/** One change to billing can show in several places, so everything about it is fetched again. */
export function useRefreshBilling() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: key });
}

export function useTimeEntries(caseId: string, page: number, unbilled = false) {
  const query = new URLSearchParams({
    page: String(page),
    limit: String(unbilled ? 100 : BILLING_PAGE_SIZE),
    ...(unbilled && { unbilled: 'true' }),
  });
  return useQuery({
    queryKey: [...key, 'time', caseId, page, unbilled],
    queryFn: () =>
      apiGet(`/api/v1/cases/${caseId}/time-entries?${query}`, paginatedSchema(timeEntrySchema)),
    placeholderData: keepPreviousData,
  });
}

export function useAddTime(caseId: string) {
  const refresh = useRefreshBilling();
  return useMutation({
    mutationFn: (input: TimeEntryInput) =>
      apiPost(`/api/v1/cases/${caseId}/time-entries`, input, entryResponse),
    onSuccess: refresh,
  });
}

export function useRemoveTime() {
  const refresh = useRefreshBilling();
  return useMutation({
    mutationFn: (id: string) => apiPost(`/api/v1/time-entries/${id}/deactivate`),
    onSuccess: refresh,
  });
}

export function useAgreement(caseId: string) {
  return useQuery({
    queryKey: [...key, 'agreement', caseId],
    queryFn: async () =>
      (await apiGet(`/api/v1/cases/${caseId}/fee-agreement`, feeAgreementResponseSchema)).agreement,
  });
}

export function useSetAgreement(caseId: string) {
  const refresh = useRefreshBilling();
  return useMutation({
    mutationFn: (input: CreateFeeAgreement) =>
      apiPut(`/api/v1/cases/${caseId}/fee-agreement`, input, feeAgreementResponseSchema),
    onSuccess: refresh,
  });
}

export function useCaseInvoices(caseId: string, page: number) {
  return useQuery({
    queryKey: [...key, 'invoices', caseId, page],
    queryFn: () =>
      apiGet(
        `/api/v1/cases/${caseId}/invoices?page=${page}&limit=${BILLING_PAGE_SIZE}`,
        invoicePage,
      ),
    placeholderData: keepPreviousData,
  });
}

export function useAllInvoices(filters: { page: number; status: InvoiceStatus | '' }) {
  const query = new URLSearchParams({
    page: String(filters.page),
    limit: String(BILLING_PAGE_SIZE),
    ...(filters.status && { status: filters.status }),
  });
  return useQuery({
    queryKey: [...key, 'all', filters],
    queryFn: () => apiGet(`/api/v1/invoices?${query}`, invoicePage),
    placeholderData: keepPreviousData,
  });
}

export function useInvoice(id: string) {
  return useQuery({
    queryKey: [...key, 'invoice', id],
    queryFn: async () => (await apiGet(`/api/v1/invoices/${id}`, invoiceResponseSchema)).invoice,
  });
}

export function useCreateInvoice(caseId: string) {
  const refresh = useRefreshBilling();
  return useMutation({
    mutationFn: async (input: CreateInvoiceInput) =>
      (await apiPost(`/api/v1/cases/${caseId}/invoices`, input, invoiceResponseSchema)).invoice,
    onSuccess: refresh,
  });
}

export function useInvoiceAction(id: string, action: 'issue' | 'void') {
  const refresh = useRefreshBilling();
  return useMutation({
    mutationFn: () => apiPost(`/api/v1/invoices/${id}/${action}`, {}, invoiceResponseSchema),
    onSuccess: refresh,
  });
}

/** The client's own invoices on one of their cases. */
export function usePortalInvoices(caseId: string, page: number) {
  return useQuery({
    queryKey: [...key, 'portal', caseId, page],
    queryFn: () =>
      apiGet(
        `/api/v1/portal/cases/${caseId}/invoices?page=${page}&limit=${BILLING_PAGE_SIZE}`,
        invoicePage,
      ),
    placeholderData: keepPreviousData,
  });
}

export function useDownloadInvoice(scope: 'team' | 'portal') {
  const base = scope === 'team' ? '/api/v1/invoices' : '/api/v1/portal/invoices';
  return useMutation({
    mutationFn: async (invoice: { id: string; number: string | null }) =>
      saveFile(await apiBlob(`${base}/${invoice.id}/pdf`), `${invoice.number ?? 'Invoice'}.pdf`),
  });
}
