/** Intake records, the conflict check, the Lawyer's decision and opening a case. */
import {
  intakeLawyersSchema,
  intakeResponseSchema,
  intakeSummarySchema,
  openCaseResponseSchema,
  paginatedSchema,
  type ConflictDecision,
  type CreateIntake,
  type Intake,
  type IntakeStatus,
  type OpenCase,
} from '@casebridge/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPatch, apiPost, ApiError } from '@/lib/api';

const base = '/api/v1/intakes';
const key = ['intakes'] as const;
const oneKey = (id: string) => [...key, 'one', id] as const;

export const INTAKES_PER_PAGE = 20;

export function useIntakes({ status, page }: { status: IntakeStatus | ''; page: number }) {
  const query = new URLSearchParams({
    page: String(page),
    limit: String(INTAKES_PER_PAGE),
    ...(status && { status }),
  });
  return useQuery({
    queryKey: [...key, 'list', { status, page }],
    queryFn: () => apiGet(`${base}?${query}`, paginatedSchema(intakeSummarySchema)),
    placeholderData: keepPreviousData,
  });
}

/** One intake. Opening it is recorded in the audit log, so it is not refetched needlessly. */
export function useIntake(id: string) {
  return useQuery({
    queryKey: oneKey(id),
    queryFn: async () =>
      (await apiGet(`${base}/${encodeURIComponent(id)}`, intakeResponseSchema)).intake,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 1,
  });
}

export function useIntakeLawyers(enabled: boolean) {
  return useQuery({
    queryKey: [...key, 'lawyers'],
    queryFn: async () => (await apiGet(`${base}/lawyers`, intakeLawyersSchema)).lawyers,
    enabled,
  });
}

/** Keeps the shown intake and the list up to date after a change. */
function useStore() {
  const queryClient = useQueryClient();
  return (intake: Intake) => {
    queryClient.setQueryData(oneKey(intake.id), intake);
    return queryClient.invalidateQueries({ queryKey: [...key, 'list'] });
  };
}

/** A refused change usually means the record moved on, so show it as it now is. */
function useReload(id: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: oneKey(id) });
}

export function useCreateIntake() {
  const store = useStore();
  return useMutation({
    mutationFn: async (input: CreateIntake) =>
      (await apiPost(base, input, intakeResponseSchema)).intake,
    onSuccess: store,
  });
}

export function useUpdateIntake(id: string) {
  const store = useStore();
  const reload = useReload(id);
  return useMutation({
    // Where an intake came from never changes, so it is not sent.
    mutationFn: async ({ client, opposingParties, caseType, facts }: CreateIntake) =>
      (
        await apiPatch(
          `${base}/${id}`,
          { client, opposingParties, caseType, facts },
          intakeResponseSchema,
        )
      ).intake,
    onSuccess: store,
    onError: reload,
  });
}

export function useRunCheck(id: string) {
  const store = useStore();
  const reload = useReload(id);
  return useMutation({
    mutationFn: async () =>
      (await apiPost(`${base}/${id}/conflict-check`, {}, intakeResponseSchema)).intake,
    onSuccess: store,
    onError: reload,
  });
}

export function useDecide(id: string) {
  const store = useStore();
  const reload = useReload(id);
  return useMutation({
    mutationFn: async (input: { decision: ConflictDecision; note: string; checkedAt: string }) =>
      (await apiPatch(`${base}/${id}/decision`, input, intakeResponseSchema)).intake,
    onSuccess: store,
    onError: reload,
  });
}

export function useOpenCase(id: string) {
  const store = useStore();
  const reload = useReload(id);
  return useMutation({
    mutationFn: (input: OpenCase) =>
      apiPost(`${base}/${id}/open-case`, input, openCaseResponseSchema),
    onSuccess: (result) => store(result.intake),
    onError: reload,
  });
}
