import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/content/PageHeader';
import { useAuth } from '@/features/auth/auth-context';
import { usePageMeta } from '@/lib/seo';
import { AdminCounts } from '../components/AdminCounts';
import { WorkDashboard } from '../components/WorkDashboard';

function Home({ role, name }: { role: 'lawyer' | 'staff' | 'admin'; name: string }) {
  const { t } = useTranslation();
  const title = t(`dashboard.${role}.title`);
  usePageMeta({ title, description: title, noIndex: true });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={title} lead={t('dashboard.welcome', { name })} />
      {role === 'admin' ? <AdminCounts /> : <WorkDashboard />}
    </div>
  );
}

/** Home for Lawyers, Staff and Admins: each role gets its own dashboard. */
export function AppHomePage() {
  const auth = useAuth();
  if (auth.status !== 'authenticated' || auth.user.role === 'client') return null;
  return <Home role={auth.user.role} name={auth.user.name} />;
}
