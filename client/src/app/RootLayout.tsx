import { useTranslation } from 'react-i18next';
import { Link, Outlet } from 'react-router';
import { AccountMenu } from '@/features/auth/components/AccountMenu';

export function RootLayout() {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between gap-4 border-b px-4 py-3">
        <Link to="/" className="font-semibold">
          {t('appName')}
        </Link>
        <AccountMenu />
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <Outlet />
      </main>
      <footer className="border-t px-4 py-3 text-sm text-muted-foreground">
        {t('disclaimer')}
      </footer>
    </div>
  );
}
