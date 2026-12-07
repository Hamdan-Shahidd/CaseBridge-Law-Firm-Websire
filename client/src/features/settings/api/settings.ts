import {
  DEFAULT_SETTINGS,
  settingsResponseSchema,
  type Settings,
  type SettingsInput,
} from '@casebridge/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPut } from '@/lib/api';

const key = ['settings'] as const;

export function useSettings() {
  return useQuery({
    queryKey: key,
    queryFn: () => apiGet('/api/v1/public/settings', settingsResponseSchema),
    staleTime: 5 * 60_000,
  });
}

/** The firm's details; the built-in ones while loading or if they cannot be loaded. */
export function useFirm(): Settings {
  return useSettings().data?.settings ?? DEFAULT_SETTINGS;
}

export function useSaveSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SettingsInput) =>
      apiPut('/api/v1/admin/settings', input, settingsResponseSchema),
    onSuccess: (data) => queryClient.setQueryData(key, data),
  });
}
