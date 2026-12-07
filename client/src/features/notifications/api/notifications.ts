/** The signed-in person's own notifications. */
import { bellItemSchema, paginatedSchema, unreadCountSchema } from '@casebridge/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiGet, apiPatch, apiPost } from '@/lib/api';

const base = '/api/v1/notifications';
const PER_PAGE = 15;
/** How often the count is checked while the window is in front. */
const CHECK_EVERY_MS = 60_000;

const keys = {
  all: ['notifications'] as const,
  unread: ['notifications', 'unread'] as const,
  list: ['notifications', 'list'] as const,
};

export function useUnreadCount() {
  return useQuery({
    queryKey: keys.unread,
    queryFn: () => apiGet(`${base}/unread-count`, unreadCountSchema),
    refetchInterval: CHECK_EVERY_MS,
  });
}

export function useNotifications(open: boolean) {
  return useInfiniteQuery({
    queryKey: keys.list,
    queryFn: ({ pageParam }) =>
      apiGet(`${base}?page=${pageParam}&limit=${PER_PAGE}`, paginatedSchema(bellItemSchema)),
    initialPageParam: 1,
    getNextPageParam: ({ page, limit, total }) => (page * limit < total ? page + 1 : undefined),
    enabled: open,
    staleTime: 0,
  });
}

export function useMarkNotifications() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: keys.all });
  const one = useMutation({
    mutationFn: (id: string) => apiPatch(`${base}/${id}/read`, {}, z.object({ read: z.boolean() })),
    onSettled: refresh,
  });
  const all = useMutation({
    mutationFn: () => apiPost(`${base}/read-all`),
    onSettled: refresh,
  });
  return { one, all };
}
