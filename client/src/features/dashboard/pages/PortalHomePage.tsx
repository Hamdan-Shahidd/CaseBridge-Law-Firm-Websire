import { useTranslation } from 'react-i18next';
import { useAuth } from '@/features/auth/auth-context';
import { MyConsultations } from '@/features/booking/components/MyConsultations';

/** Client home. Cases join it with the portal (M7) and dashboards (M11). */
export function PortalHomePage() {
  const { t } = useTranslation();
  const auth = useAuth();
  const name = auth.status === 'authenticated' ? auth.user.name : '';

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="type-title">{t('portal.title')}</h1>
        <p className="text-muted-foreground" dir="auto">
          {t('portal.welcome', { name })}
        </p>
      </div>
      <section aria-labelledby="consultations-title" className="flex flex-col gap-4">
        <h2 id="consultations-title" className="type-heading">
          {t('portal.consultationsTitle')}
        </h2>
        <MyConsultations />
      </section>
    </div>
  );
}
