/** The firm's enquiry inbox. */
import {
  enquirySchema,
  paginatedSchema,
  type EnquiryStatus,
  type EnquiryType,
} from '@casebridge/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiGet, apiPatch } from '@/lib/api';

const base = '/api/v1/enquiries';
const key = ['enquiries'] as const;
const response = z.object({ enquiry: enquirySchema });

export const ENQUIRIES_PER_PAGE = 20;

export interface EnquiryFilters {
  status: EnquiryStatus | '';
  type: EnquiryType | '';
  page: number;
}

export function useEnquiries(filters: EnquiryFilters) {
  const query = new URLSearchParams({
    page: String(filters.page),
    limit: String(ENQUIRIES_PER_PAGE),
    ...(filters.status && { status: filters.status }),
    ...(filters.type && { type: filters.type }),
  });
  return useQuery({
    queryKey: [...key, 'list', filters],
    queryFn: () => apiGet(`${base}?${query}`, paginatedSchema(enquirySchema)),
    placeholderData: keepPreviousData,
  });
}

/** One enquiry. Opening it is recorded in the audit log, so it is not refetched needlessly. */
export function useEnquiry(id: string) {
  return useQuery({
    queryKey: [...key, 'one', id],
    queryFn: async () => (await apiGet(`${base}/${id}`, response)).enquiry,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
}

export function useSetEnquiryStatus(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (status: EnquiryStatus) =>
      (await apiPatch(`${base}/${id}`, { status }, response)).enquiry,
    onSuccess: (enquiry) => {
      queryClient.setQueryData([...key, 'one', id], enquiry);
      return queryClient.invalidateQueries({ queryKey: [...key, 'list'] });
    },
  });
}
