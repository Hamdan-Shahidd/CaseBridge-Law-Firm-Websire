import {
  userSchema,
  type ForgotPasswordRequest,
  type LoginRequest,
  type SetPasswordRequest,
  type UpdateLanguage,
  type User,
} from '@casebridge/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { ApiError, apiGet, apiPatch, apiPost } from '@/lib/api';
import { browser } from '@/lib/browser';

export const meQueryKey = ['auth', 'me'] as const;

const userResponseSchema = z.object({ user: userSchema });

/** The signed-in user, or null for a visitor. */
async function fetchMe(): Promise<User | null> {
  try {
    return (await apiGet('/api/v1/auth/me', userResponseSchema)).user;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export function useMe() {
  return useQuery({ queryKey: meQueryKey, queryFn: fetchMe, staleTime: 5 * 60_000, retry: false });
}

/** Signing in by any route stores the user, so guards and headers update at once. */
function useSignInMutation<Input>(path: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: Input) => (await apiPost(path, input, userResponseSchema)).user,
    onSuccess: (user) => {
      queryClient.setQueryData(meQueryKey, user);
    },
  });
}

export const useLogin = () => useSignInMutation<LoginRequest>('/api/v1/auth/login');
export const useAcceptInvite = () =>
  useSignInMutation<SetPasswordRequest>('/api/v1/auth/accept-invite');
export const useResetPassword = () =>
  useSignInMutation<SetPasswordRequest>('/api/v1/auth/reset-password');

/** Saves the signed-in person's language, which their emails are written in. */
export function useSaveLanguage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpdateLanguage) =>
      (await apiPatch('/api/v1/auth/me/language', input, userResponseSchema)).user,
    onSuccess: (user) => {
      queryClient.setQueryData(meQueryKey, user);
    },
  });
}

export function useForgotPassword() {
  return useMutation({
    mutationFn: (input: ForgotPasswordRequest) => apiPost('/api/v1/auth/forgot-password', input),
  });
}

/**
 * Signs out: ends the session on the server (or tries to), then loads the sign-in page afresh.
 * The full page load leaves nothing from this user's session in memory, which matters on shared
 * office computers, and no page or guard can react to a half-finished sign-out.
 */
export function useSignOut() {
  return useMutation({
    mutationFn: async () => {
      // Sign out locally even if the server can't be reached.
      await apiPost('/api/v1/auth/logout').catch(() => undefined);
      browser.loadPage('/login');
    },
  });
}
