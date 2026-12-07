import {
  adminDashboardSchema,
  clientDashboardSchema,
  workDashboardSchema,
} from '@casebridge/shared';
import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/lib/api';

/** A home page is looked at again and again, so it is fetched afresh on return. */
const live = { staleTime: 30_000 } as const;

export const useWorkDashboard = () =>
  useQuery({
    queryKey: ['dashboard', 'work'],
    queryFn: () => apiGet('/api/v1/dashboard/work', workDashboardSchema),
    ...live,
  });

export const useAdminDashboard = () =>
  useQuery({
    queryKey: ['dashboard', 'admin'],
    queryFn: () => apiGet('/api/v1/dashboard/admin', adminDashboardSchema),
    ...live,
  });

export const useClientDashboard = () =>
  useQuery({
    queryKey: ['dashboard', 'client'],
    queryFn: () => apiGet('/api/v1/portal/dashboard', clientDashboardSchema),
    ...live,
  });
