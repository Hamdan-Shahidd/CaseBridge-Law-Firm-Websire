/** Working hours and booked consultations, for signed-in people. The API decides who sees what. */
import {
  availabilityLawyersSchema,
  availabilitySettingsSchema,
  consultationResponseSchema,
  consultationSchema,
  paginatedSchema,
  type Availability,
} from '@casebridge/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiGet, apiPost, apiRequest } from '@/lib/api';

const availabilityKey = ['availability'] as const;
const consultationsKey = ['consultations'] as const;
const settingsResponse = z.object({ availability: availabilitySettingsSchema });

export const CONSULTATIONS_PER_PAGE = 20;

export function useAvailabilityLawyers() {
  return useQuery({
    queryKey: [...availabilityKey, 'lawyers'],
    queryFn: async () => (await apiGet('/api/v1/availability', availabilityLawyersSchema)).lawyers,
  });
}

export function useAvailability(lawyerId: string) {
  return useQuery({
    queryKey: [...availabilityKey, lawyerId],
    queryFn: async () =>
      (await apiGet(`/api/v1/availability/${lawyerId}`, settingsResponse)).availability,
    // The form must not be reset under the person typing in it.
    refetchOnWindowFocus: false,
  });
}

export function useSaveAvailability(lawyerId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: Availability) =>
      (
        await apiRequest('PUT', `/api/v1/availability/${lawyerId}`, {
          body: input,
          schema: settingsResponse,
        })
      ).availability,
    onSuccess: (saved) => {
      queryClient.setQueryData([...availabilityKey, lawyerId], saved);
      return queryClient.invalidateQueries({ queryKey: ['public', 'slots'] });
    },
  });
}

export interface ConsultationFilters {
  from: string;
  status: '' | 'confirmed' | 'cancelled';
  page: number;
}

export function useConsultations({ from, status, page }: ConsultationFilters) {
  const query = new URLSearchParams({
    page: String(page),
    limit: String(CONSULTATIONS_PER_PAGE),
    ...(from && { from }),
    ...(status && { status }),
  });
  return useQuery({
    queryKey: [...consultationsKey, { from, status, page }],
    queryFn: () => apiGet(`/api/v1/consultations?${query}`, paginatedSchema(consultationSchema)),
    placeholderData: keepPreviousData,
  });
}

/** One consultation. Opening it is recorded in the audit log, so it is not refetched needlessly. */
export function useConsultation(id: string) {
  return useQuery({
    queryKey: [...consultationsKey, 'one', id],
    queryFn: async () =>
      (await apiGet(`/api/v1/consultations/${id}`, consultationResponseSchema)).consultation,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
}

export function useCancelConsultation(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (await apiPost(`/api/v1/consultations/${id}/cancel`, {}, consultationResponseSchema))
        .consultation,
    onSuccess: (consultation) => {
      queryClient.setQueryData([...consultationsKey, 'one', id], consultation);
      return queryClient.invalidateQueries({
        queryKey: consultationsKey,
        predicate: (query) => query.queryKey[1] !== 'one',
      });
    },
  });
}
