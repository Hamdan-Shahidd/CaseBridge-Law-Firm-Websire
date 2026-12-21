import { can } from '@casebridge/shared';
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
        <NavLink to="/app/cases" className={linkClass}>
          {t('nav.cases')}
        </NavLink>
        <NavLink to="/app/tasks" className={linkClass}>
          {t('nav.tasks')}
        </NavLink>
        <NavLink to="/app/calendar" className={linkClass}>
          {t('nav.calendar')}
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
        {auth.status === 'authenticated' && can(auth.user.role, 'chats.read') && (
          <NavLink to="/app/chats" className={linkClass}>
            {t('nav.chats')}
          </NavLink>
        )}
        {auth.status === 'authenticated' && can(auth.user.role, 'whatsapp.read') && (
          <NavLink to="/app/whatsapp" className={linkClass}>
            {t('nav.whatsapp')}
          </NavLink>
        )}
        {auth.status === 'authenticated' && can(auth.user.role, 'billing.read') && (
          <NavLink to="/app/billing" className={linkClass}>
            {t('nav.billing')}
          </NavLink>
        )}
        {auth.status === 'authenticated' && can(auth.user.role, 'payments.read') && (
          <NavLink to="/app/payments" className={linkClass}>
            {t('nav.payments')}
          </NavLink>
        )}
        {auth.status === 'authenticated' && can(auth.user.role, 'reports.read') && (
          <NavLink to="/app/reports" className={linkClass}>
            {t('nav.reports')}
          </NavLink>
        )}
        <NavLink to="/app/intakes" className={linkClass}>
          {t('nav.intakes')}
        </NavLink>
        <NavLink to="/app/articles" className={linkClass}>
          {t('nav.articles')}
        </NavLink>
        {isAdmin && (
          <NavLink to="/app/admin" className={linkClass}>
            {t('nav.admin')}
          </NavLink>
        )}
      </nav>
      <Outlet />
    </div>
  );
}
