/** Cases, their timeline and internal notes. */
import {
  caseEventResponseSchema,
  caseEventSchema,
  caseFiltersSchema,
  caseNoteResponseSchema,
  caseNoteSchema,
  caseResponseSchema,
  caseSummarySchema,
  paginatedSchema,
  type CaseDetail,
  type CaseStatus,
  type CreateCaseEvent,
  type UpdateCase,
} from '@casebridge/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiGet, apiPatch, apiPost, apiPut, ApiError } from '@/lib/api';

const base = '/api/v1/cases';
const key = ['cases'] as const;
export const caseKeys = {
  list: [...key, 'list'] as const,
  filters: [...key, 'filters'] as const,
  one: (id: string) => [...key, 'one', id] as const,
  timeline: (id: string) => [...key, 'timeline', id] as const,
  notes: (id: string) => [...key, 'notes', id] as const,
  documents: (id: string) => [...key, 'documents', id] as const,
};

export const CASES_PER_PAGE = 20;
export const ENTRIES_PER_PAGE = 20;

export interface CaseListFilters {
  status: CaseStatus | '';
  court: string;
  lawyerId: string;
  clientId: string;
  q: string;
  deactivated: boolean;
  page: number;
}

/**
 * Views of a case are recorded in the audit log, so they are fetched when opened and not again
 * just because the window regained focus.
 */
export const viewed = {
  staleTime: 30_000,
  refetchOnWindowFocus: false,
  retry: (count: number, error: Error) =>
    !(error instanceof ApiError && error.status < 500) && count < 1,
} as const;

export function useCases(filters: CaseListFilters) {
  const { page, deactivated, ...chosen } = filters;
  const query = new URLSearchParams({ page: String(page), limit: String(CASES_PER_PAGE) });
  for (const [name, value] of Object.entries(chosen)) if (value) query.set(name, value);
  if (deactivated) query.set('deactivated', 'true');
  return useQuery({
    queryKey: [...caseKeys.list, filters],
    queryFn: () => apiGet(`${base}?${query}`, paginatedSchema(caseSummarySchema)),
    placeholderData: keepPreviousData,
  });
}

export function useCaseFilters() {
  return useQuery({
    queryKey: caseKeys.filters,
    queryFn: () => apiGet(`${base}/filters`, caseFiltersSchema),
  });
}

export function useCase(id: string) {
  return useQuery({
    queryKey: caseKeys.one(id),
    queryFn: async () =>
      (await apiGet(`${base}/${encodeURIComponent(id)}`, caseResponseSchema)).case,
    ...viewed,
    staleTime: Infinity,
    gcTime: 0,
  });
}

/** Shows the changed case and drops what the change made out of date. */
function useStoreCase() {
  const queryClient = useQueryClient();
  return (record: CaseDetail) => {
    queryClient.setQueryData(caseKeys.one(record.id), record);
    return Promise.all(
      [caseKeys.list, caseKeys.filters, caseKeys.timeline(record.id)].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
  };
}

export function useUpdateCase(id: string) {
  const store = useStoreCase();
  return useMutation({
    mutationFn: async (changes: UpdateCase) =>
      (await apiPatch(`${base}/${id}`, changes, caseResponseSchema)).case,
    onSuccess: store,
  });
}

export function useAssignLawyers(id: string) {
  const store = useStoreCase();
  return useMutation({
    mutationFn: async (lawyerIds: string[]) =>
      (await apiPut(`${base}/${id}/lawyers`, { lawyerIds }, caseResponseSchema)).case,
    onSuccess: store,
  });
}

export function useSetCaseActive(id: string) {
  const store = useStoreCase();
  return useMutation({
    mutationFn: async (active: boolean) => {
      const action = active ? 'reactivate' : 'deactivate';
      return (await apiPost(`${base}/${id}/${action}`, {}, caseResponseSchema)).case;
    },
    onSuccess: store,
  });
}

const page = (path: string, number: number) => `${path}?page=${number}&limit=${ENTRIES_PER_PAGE}`;
const hiddenSchema = z.object({ hidden: z.boolean() });

export function useTimeline(caseId: string, number: number) {
  return useQuery({
    queryKey: [...caseKeys.timeline(caseId), number],
    queryFn: () =>
      apiGet(page(`${base}/${caseId}/timeline`, number), paginatedSchema(caseEventSchema)),
    placeholderData: keepPreviousData,
    ...viewed,
  });
}

export function useNotes(caseId: string, number: number) {
  return useQuery({
    queryKey: [...caseKeys.notes(caseId), number],
    queryFn: () => apiGet(page(`${base}/${caseId}/notes`, number), paginatedSchema(caseNoteSchema)),
    placeholderData: keepPreviousData,
    ...viewed,
  });
}

/** A change to one of a case's lists: afterwards that list is fetched again. */
function useListChange<Input>(
  queryKey: readonly unknown[],
  mutationFn: (input: Input) => Promise<unknown>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });
}

export const useAddEvent = (caseId: string) =>
  useListChange(caseKeys.timeline(caseId), (input: CreateCaseEvent) =>
    apiPost(`${base}/${caseId}/events`, input, caseEventResponseSchema),
  );

export const useHideEvent = (caseId: string) =>
  useListChange(caseKeys.timeline(caseId), (eventId: string) =>
    apiPost(`/api/v1/case-events/${eventId}/hide`, {}, hiddenSchema),
  );

export const useAddNote = (caseId: string) =>
  useListChange(caseKeys.notes(caseId), (body: string) =>
    apiPost(`${base}/${caseId}/notes`, { body }, caseNoteResponseSchema),
  );

export const useHideNote = (caseId: string) =>
  useListChange(caseKeys.notes(caseId), (noteId: string) =>
    apiPost(`/api/v1/case-notes/${noteId}/hide`, {}, hiddenSchema),
  );
