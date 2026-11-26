import { paginatedSchema, userSchema, type CreateUserRequest, type User } from '@casebridge/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiGet, apiPost } from '@/lib/api';

const usersKey = ['admin', 'users'] as const;
const pageSchema = paginatedSchema(userSchema);
const userResponseSchema = z.object({ user: userSchema });

export const PAGE_SIZE = 20;

export function useUsers(page: number) {
  return useQuery({
    queryKey: [...usersKey, { page }],
    queryFn: () => apiGet(`/api/v1/admin/users?page=${page}&limit=${PAGE_SIZE}`, pageSchema),
    placeholderData: keepPreviousData,
  });
}

/** Any change to a user refreshes the list. */
function useUserAction<Input, Output>(request: (input: Input) => Promise<Output>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: usersKey }),
  });
}

export const useCreateUser = () =>
  useUserAction(
    async (input: CreateUserRequest) =>
      (await apiPost('/api/v1/admin/users', input, userResponseSchema)).user,
  );

export const useResendInvite = () =>
  useUserAction((user: User) => apiPost(`/api/v1/admin/users/${user.id}/resend-invite`));

export const useDeactivateUser = () =>
  useUserAction(
    async (user: User) =>
      (await apiPost(`/api/v1/admin/users/${user.id}/deactivate`, {}, userResponseSchema)).user,
  );

export const useReactivateUser = () =>
  useUserAction(
    async (user: User) =>
      (await apiPost(`/api/v1/admin/users/${user.id}/reactivate`, {}, userResponseSchema)).user,
  );
