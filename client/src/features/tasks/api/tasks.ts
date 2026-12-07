import {
  assigneesSchema,
  paginatedSchema,
  taskResponseSchema,
  taskSchema,
  type CreateTask,
  type ListTasksQuery,
  type UpdateTask,
} from '@casebridge/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { viewed } from '@/features/cases/api/cases';
import { apiGet, apiPatch, apiPost } from '@/lib/api';

/** Large, so a week's work fits on one screen; more than this is paged. */
export const TASKS_PER_PAGE = 100;

export type TaskFilters = Pick<ListTasksQuery, 'mine' | 'due' | 'status'> & {
  caseId?: string;
  page: number;
};

const keys = {
  all: ['tasks'] as const,
  list: (filters: TaskFilters) => ['tasks', 'list', filters] as const,
  assignees: (caseId: string) => ['tasks', 'assignees', caseId] as const,
};

export function useTasks({ mine, due, status, caseId, page }: TaskFilters) {
  const query = new URLSearchParams({
    due,
    status,
    page: String(page),
    limit: String(TASKS_PER_PAGE),
  });
  if (mine) query.set('mine', 'true');
  if (caseId) query.set('caseId', caseId);
  return useQuery({
    queryKey: keys.list({ mine, due, status, page, ...(caseId && { caseId }) }),
    queryFn: () => apiGet(`/api/v1/tasks?${query.toString()}`, paginatedSchema(taskSchema)),
    placeholderData: keepPreviousData,
    ...viewed,
    refetchOnWindowFocus: true,
  });
}

export function useAssignees(caseId: string) {
  return useQuery({
    queryKey: keys.assignees(caseId),
    queryFn: () => apiGet(`/api/v1/cases/${caseId}/assignees`, assigneesSchema),
  });
}

/** After any change, every list of tasks and the dashboard are out of date. */
function useTaskChange<Input>(mutationFn: (input: Input) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () =>
      Promise.all(
        [keys.all, ['dashboard']].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
  });
}

export const useCreateTask = (caseId: string) =>
  useTaskChange((input: CreateTask) =>
    apiPost(`/api/v1/cases/${caseId}/tasks`, input, taskResponseSchema),
  );

export const useUpdateTask = () =>
  useTaskChange(({ id, changes }: { id: string; changes: UpdateTask }) =>
    apiPatch(`/api/v1/tasks/${id}`, changes, taskResponseSchema),
  );
