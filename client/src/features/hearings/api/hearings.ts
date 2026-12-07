/** Hearings: the calendar, one case's list and every change to a hearing. */
import {
  hearingFiltersSchema,
  hearingResponseSchema,
  hearingSchema,
  paginatedSchema,
  type CancelHearing,
  type CreateHearing,
  type Hearing,
  type HearingOutcome,
  type RescheduleHearing,
  type UpdateHearing,
} from '@casebridge/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { caseKeys } from '@/features/cases/api/cases';
import { apiGet, apiPatch, apiPost } from '@/lib/api';

const base = '/api/v1/hearings';
const key = ['hearings'] as const;

export const HEARINGS_PER_PAGE = 20;
/** The calendar asks for the largest pages the API gives, and for as many as the period needs. */
const CALENDAR_PAGE = 100;
const MOST_PAGES = 20;

export interface CalendarFilters {
  from: string;
  to: string;
  lawyerId: string;
  court: string;
}

export function useCalendar(filters: CalendarFilters) {
  return useQuery({
    queryKey: [...key, 'calendar', filters],
    queryFn: async () => {
      const hearings: Hearing[] = [];
      for (let page = 1; page <= MOST_PAGES; page++) {
        const query = new URLSearchParams({ page: String(page), limit: String(CALENDAR_PAGE) });
        for (const [name, value] of Object.entries<string>({ ...filters })) {
          if (value) query.set(name, value);
        }
        const found = await apiGet(`${base}?${query}`, paginatedSchema(hearingSchema));
        hearings.push(...found.items);
        if (found.items.length === 0 || hearings.length >= found.total) break;
      }
      return hearings;
    },
    placeholderData: keepPreviousData,
  });
}

export function useHearingFilters() {
  return useQuery({
    queryKey: [...key, 'filters'],
    queryFn: () => apiGet(`${base}/filters`, hearingFiltersSchema),
  });
}

export function useCaseHearings(caseId: string, page: number) {
  return useQuery({
    queryKey: [...key, 'case', caseId, page],
    queryFn: () =>
      apiGet(
        `/api/v1/cases/${caseId}/hearings?page=${page}&limit=${HEARINGS_PER_PAGE}`,
        paginatedSchema(hearingSchema),
      ),
    placeholderData: keepPreviousData,
  });
}

/**
 * A change to a hearing. Afterwards the hearings, the case and its timeline are fetched again,
 * also after a refusal, which usually means someone else changed the hearing first.
 */
function useHearingChange<Input>(caseId: string, mutationFn: (input: Input) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    // Not awaited: moving a hearing out of the calendar's period closes the dialog showing it,
    // which would drop the caller's success message.
    onSettled: () => {
      for (const queryKey of [key, caseKeys.one(caseId), caseKeys.timeline(caseId)]) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
  });
}

export const useAddHearing = (caseId: string) =>
  useHearingChange(caseId, (input: CreateHearing) =>
    apiPost(`/api/v1/cases/${caseId}/hearings`, input, hearingResponseSchema),
  );

export const useReschedule = ({ id, caseId }: Hearing) =>
  useHearingChange(caseId, (input: RescheduleHearing) =>
    apiPost(`${base}/${id}/reschedule`, input, hearingResponseSchema),
  );

export const useUpdateHearing = ({ id, caseId }: Hearing) =>
  useHearingChange(caseId, (input: UpdateHearing) =>
    apiPatch(`${base}/${id}`, input, hearingResponseSchema),
  );

export const useCancelHearing = ({ id, caseId }: Hearing) =>
  useHearingChange(caseId, (input: CancelHearing) =>
    apiPost(`${base}/${id}/cancel`, input, hearingResponseSchema),
  );

export const useRecordOutcome = ({ id, caseId }: Hearing) =>
  useHearingChange(caseId, (input: HearingOutcome) =>
    apiPost(`${base}/${id}/outcome`, input, hearingResponseSchema),
  );
