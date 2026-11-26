import { linkTokenSchema } from '@casebridge/shared';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

/**
 * Reads the one-time token from the `#token=…` part of an email link, then removes it from the
 * address bar so it doesn't stay in history or get copied. The `#` part is never sent to servers.
 */
export function useLinkToken(): string | null {
  const location = useLocation();
  const navigate = useNavigate();
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get('token'));

  useEffect(() => {
    if (location.hash) {
      void navigate({ pathname: location.pathname, search: location.search }, { replace: true });
    }
  }, [location.hash, location.pathname, location.search, navigate]);

  return token && linkTokenSchema.safeParse(token).success ? token : null;
}
