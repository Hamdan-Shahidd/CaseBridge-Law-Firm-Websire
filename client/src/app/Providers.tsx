import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Direction } from 'radix-ui';
import { useState, type ReactNode } from 'react';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { useDocumentDirection } from '@/lib/document-direction';

export function Providers({ children }: { children: ReactNode }) {
  // One client per app instance, so tests never share a cache.
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } }),
  );
  // Radix components (menus, radios, selects, tabs) read direction from this provider, not from
  // the page; without it they stay left to right on Urdu pages and misplace their parts.
  const dir = useDocumentDirection();

  return (
    <Direction.Provider dir={dir}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>{children}</AuthProvider>
      </QueryClientProvider>
    </Direction.Provider>
  );
}
