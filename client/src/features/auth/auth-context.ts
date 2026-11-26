import type { User } from '@casebridge/shared';
import { createContext, useContext } from 'react';

export type AuthState =
  | { status: 'loading'; user: null }
  | { status: 'error'; user: null; retry: () => void }
  | { status: 'anonymous'; user: null }
  | { status: 'authenticated'; user: User };

export const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const state = useContext(AuthContext);
  if (!state) throw new Error('useAuth must be used inside AuthProvider');
  return state;
}
