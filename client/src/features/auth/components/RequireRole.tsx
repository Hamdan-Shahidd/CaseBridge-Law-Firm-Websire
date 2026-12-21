import type { Role } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Navigate, Outlet, useLocation } from 'react-router';
import { ForbiddenPage } from '@/app/ForbiddenPage';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '../auth-context';
import { ADMIN_ROLES, CLIENT_ROLES, TEAM_ROLES } from '../navigation';

/**
 * Shows the nested routes only to the given roles. Visitors go to sign in and come back here;
 * other roles see "no access". The API checks again on every request; this only shapes the UI.
 */
export function RequireRole({ roles }: { roles: readonly Role[] }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const location = useLocation();

  if (auth.status === 'loading') {
    return (
      <p role="status" className="flex items-center gap-2 text-muted-foreground">
        <Spinner />
        {t('auth.checkingSession')}
      </p>
    );
  }

  if (auth.status === 'error') {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>{t('auth.sessionCheckFailed')}</p>
        <Button onClick={auth.retry}>{t('common.tryAgain')}</Button>
      </div>
    );
  }

  if (auth.status === 'anonymous') {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }

  if (!roles.includes(auth.user.role)) return <ForbiddenPage />;

  return <Outlet />;
}

export const ClientArea = () => <RequireRole roles={CLIENT_ROLES} />;
export const TeamArea = () => <RequireRole roles={TEAM_ROLES} />;
export const AdminArea = () => <RequireRole roles={ADMIN_ROLES} />;
/** The WhatsApp inbox: the office staff and Admins, as the API allows. */
export const WhatsappArea = () => <RequireRole roles={['staff', 'admin']} />;
