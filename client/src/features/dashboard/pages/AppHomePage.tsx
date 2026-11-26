import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Card, CardContent } from '@/components/ui/card';
import { useAuth } from '@/features/auth/auth-context';

/** Home for Lawyers, Staff and Admins: each role gets its own dashboard. Filled in by M11. */
export function AppHomePage() {
  const { t } = useTranslation();
  const auth = useAuth();
  if (auth.status !== 'authenticated' || auth.user.role === 'client') return null;
  const { role, name } = auth.user;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-semibold">{t(`dashboard.${role}.title`)}</h1>
        <p className="text-muted-foreground" dir="auto">
          {t('dashboard.welcome', { name })}
        </p>
      </div>
      <Card>
        <CardContent className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">{t(`dashboard.${role}.plan`)}</p>
          {role === 'admin' && (
            <Link to="/app/admin/users" className="text-sm underline underline-offset-4">
              {t('dashboard.admin.manageUsers')}
            </Link>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
