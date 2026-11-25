import { useTranslation } from 'react-i18next';
import { Link, Outlet } from 'react-router';

export function RootLayout() {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b px-4 py-3">
        <Link to="/" className="font-semibold">
          {t('appName')}
        </Link>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        <Outlet />
      </main>
      <footer className="text-muted-foreground border-t px-4 py-3 text-sm">
        {t('disclaimer')}
      </footer>
    </div>
  );
}
