import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { QueryState } from '@/components/data/QueryState';
import { Button } from '@/components/ui/button';
import { useAdminDashboard } from '../api/dashboard';

const COUNTS = [
  ['openCases', 'dashboard.openCases', '/app/cases?status=open'],
  ['consultationsThisMonth', 'dashboard.monthConsultations', '/app/consultations'],
  ['newEnquiries', 'dashboard.newEnquiries', '/app/enquiries'],
] as const;

export function AdminCounts() {
  const { t } = useTranslation();
  const counts = useAdminDashboard();

  return (
    <div className="flex flex-col gap-6">
      <QueryState
        query={counts}
        loadingLabel={t('dashboard.loading')}
        errorMessage={t('dashboard.loadFailed')}
      >
        {(data) => (
          <ul className="grid gap-4 sm:grid-cols-3">
            {COUNTS.map(([name, label, to]) => (
              <li key={name}>
                <Link
                  to={to}
                  className="flex h-full flex-col gap-1 rounded-xl border bg-card p-4 hover:bg-muted"
                >
                  <span className="type-title type-figures">{data[name]}</span>
                  <span className="type-body text-muted-foreground">{t(label)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
      <Button asChild variant="outline" className="self-start">
        <Link to="/app/admin">{t('dashboard.manage')}</Link>
      </Button>
    </div>
  );
}
