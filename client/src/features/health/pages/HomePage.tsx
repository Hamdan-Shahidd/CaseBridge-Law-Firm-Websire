import { useTranslation } from 'react-i18next';
import { ApiStatus } from '../components/ApiStatus';

/** Placeholder home page that shows the app can reach the API. Replaced by the public site (M2). */
export function HomePage() {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-semibold">{t('home.title')}</h1>
        <p className="text-muted-foreground">{t('home.intro')}</p>
      </div>
      <ApiStatus />
    </div>
  );
}
