/** Online payments (G1): what is payable, paying it, and the office's list and refunds. */
import {
  checkoutResponseSchema,
  invoiceResponseSchema,
  paginatedSchema,
  paymentRecordSchema,
  paymentSettingsResponseSchema,
  paymentTermsSchema,
  paymentViewResponseSchema,
  type BookingDetailsInput,
  type OfflinePayment,
  type PaymentSettings,
  type PaymentStatus,
} from '@casebridge/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiGet, apiPost, apiPut } from '@/lib/api';
import { useRefreshBilling } from '@/features/billing/api/billing';

const base = '/api/v1/public/payments';

export function usePaymentTerms() {
  return useQuery({
    queryKey: ['payments', 'terms'],
    queryFn: () => apiGet(`${base}/terms`, paymentTermsSchema),
    // The fee shown must be the fee charged.
    staleTime: 0,
  });
}

export function useBookingCheckout() {
  return useMutation({
    mutationFn: ({ id, ...input }: BookingDetailsInput & { id: string; holdToken: string }) =>
      apiPost(`${base}/booking`, { ...input, bookingId: id }, checkoutResponseSchema),
  });
}

export function useInvoiceCheckout() {
  return useMutation({
    mutationFn: (invoiceId: string) =>
      apiPost(`/api/v1/portal/invoices/${invoiceId}/checkout`, {}, checkoutResponseSchema),
  });
}

/** How often, and how many times, the return page asks again while Safepay has not confirmed. */
export const CHECK_EVERY_MS = 3000;
export const CHECKS = 20;

export function usePayment(id: string, paymentKey: string | null) {
  return useQuery({
    queryKey: ['payments', 'one', id],
    queryFn: async () =>
      (await apiPost(`${base}/${id}/status`, { key: paymentKey }, paymentViewResponseSchema))
        .payment,
    enabled: paymentKey !== null,
    gcTime: 0,
    retry: 1,
    refetchInterval: (query) =>
      query.state.data?.status === 'pending' && query.state.dataUpdateCount < CHECKS
        ? CHECK_EVERY_MS
        : false,
  });
}

export function useDemoPayment(id: string, paymentKey: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (outcome: 'success' | 'failure') =>
      (await apiPost(`${base}/${id}/demo`, { key: paymentKey, outcome }, paymentViewResponseSchema))
        .payment,
    onSuccess: (payment) => queryClient.setQueryData(['payments', 'one', id], payment),
  });
}

// ---- The office ---------------------------------------------------------------------------------

export const PAYMENTS_PER_PAGE = 20;

export function usePayments(filters: { page: number; status: PaymentStatus | '' }) {
  const query = new URLSearchParams({
    page: String(filters.page),
    limit: String(PAYMENTS_PER_PAGE),
    ...(filters.status && { status: filters.status }),
  });
  return useQuery({
    queryKey: ['payments', 'list', filters],
    queryFn: () => apiGet(`/api/v1/payments?${query}`, paginatedSchema(paymentRecordSchema)),
    placeholderData: keepPreviousData,
  });
}

export function useRefund(id: string) {
  const queryClient = useQueryClient();
  const refresh = useRefreshBilling();
  return useMutation({
    mutationFn: (byHand: boolean) =>
      apiPost(
        `/api/v1/payments/${id}/refund`,
        { byHand },
        z.object({ payment: paymentRecordSchema }),
      ),
    // Even a refused refund changes how the payment stands.
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: ['payments', 'list'] });
      await refresh();
    },
  });
}

export function useRecordPayment(invoiceId: string) {
  const refresh = useRefreshBilling();
  return useMutation({
    mutationFn: (input: OfflinePayment) =>
      apiPost(`/api/v1/invoices/${invoiceId}/payments`, input, invoiceResponseSchema),
    onSuccess: refresh,
  });
}

const settingsKey = ['payments', 'settings'] as const;
const settingsUrl = '/api/v1/admin/payment-settings';

export function usePaymentSettings() {
  return useQuery({
    queryKey: settingsKey,
    queryFn: () => apiGet(settingsUrl, paymentSettingsResponseSchema),
    refetchOnWindowFocus: false,
  });
}

export function useSavePaymentSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PaymentSettings) =>
      apiPut(settingsUrl, input, paymentSettingsResponseSchema),
    onSuccess: (saved) => queryClient.setQueryData(settingsKey, saved),
  });
}
