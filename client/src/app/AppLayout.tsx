import { useTranslation } from 'react-i18next';
import { NavLink, Outlet } from 'react-router';
import { useAuth } from '@/features/auth/auth-context';
import { cn } from '@/lib/utils';

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn('rounded-md px-3 py-1.5 text-sm', isActive ? 'bg-muted font-medium' : 'hover:bg-muted/60');

/** The firm's side of the app: Lawyers, Staff and Admins. */
export function AppLayout() {
  const { t } = useTranslation();
  const auth = useAuth();
  const isAdmin = auth.status === 'authenticated' && auth.user.role === 'admin';

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label={t('nav.main')} className="flex flex-wrap gap-1 border-b pb-3">
        <NavLink to="/app" end className={linkClass}>
          {t('nav.dashboard')}
        </NavLink>
        <NavLink to="/app/consultations" className={linkClass}>
          {t('nav.consultations')}
        </NavLink>
        <NavLink to="/app/availability" className={linkClass}>
          {t('nav.availability')}
        </NavLink>
        <NavLink to="/app/enquiries" className={linkClass}>
          {t('nav.enquiries')}
        </NavLink>
        <NavLink to="/app/intakes" className={linkClass}>
          {t('nav.intakes')}
        </NavLink>
        <NavLink to="/app/articles" className={linkClass}>
          {t('nav.articles')}
        </NavLink>
        {isAdmin && (
          <>
            <NavLink to="/app/admin/practice-areas" className={linkClass}>
              {t('nav.practiceAreas')}
            </NavLink>
            <NavLink to="/app/admin/lawyers" className={linkClass}>
              {t('nav.lawyerProfiles')}
            </NavLink>
            <NavLink to="/app/admin/users" className={linkClass}>
              {t('nav.users')}
            </NavLink>
          </>
        )}
      </nav>
      <Outlet />
    </div>
  );
}
