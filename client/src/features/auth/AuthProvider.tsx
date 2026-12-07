import { useQueryClient } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import { currentLanguage, setLanguage, storedLanguage } from '@/i18n/language';
import { onSessionExpired } from '@/lib/api';
import { meQueryKey, useMe } from './api/auth';
import { AuthContext, type AuthState } from './auth-context';

/** Loads who is signed in once, and shares it with guards, headers and pages. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const me = useMe();

  // When the session can't be renewed, forget the user; guards then show the sign-in page.
  useEffect(
    () =>
      onSessionExpired(() => {
        queryClient.setQueryData(meQueryKey, null);
      }),
    [queryClient],
  );

  // Until someone chooses on this device, a signed-in person sees their account's language.
  const accountLanguage = me.data?.language;
  useEffect(() => {
    if (!accountLanguage || storedLanguage() || accountLanguage === currentLanguage()) return;
    void setLanguage(accountLanguage, { remember: false });
  }, [accountLanguage]);

  let state: AuthState;
  if (me.isPending) state = { status: 'loading', user: null };
  else if (me.isError) state = { status: 'error', user: null, retry: () => void me.refetch() };
  else if (me.data) state = { status: 'authenticated', user: me.data };
  else state = { status: 'anonymous', user: null };

  return <AuthContext value={state}>{children}</AuthContext>;
}
