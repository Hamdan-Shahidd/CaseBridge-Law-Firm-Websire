import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/features/auth/auth-context';

/** Client home. Placeholder until the portal (M7) and dashboards (M11). */
export function PortalHomePage() {
  const { t } = useTranslation();
  const auth = useAuth();
  const name = auth.status === 'authenticated' ? auth.user.name : '';

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-semibold">{t('portal.title')}</h1>
        <p className="text-muted-foreground" dir="auto">
          {t('portal.welcome', { name })}
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{t('portal.consultationsTitle')}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">{t('portal.consultationsEmpty')}</p>
        </CardContent>
      </Card>
    </div>
  );
}
