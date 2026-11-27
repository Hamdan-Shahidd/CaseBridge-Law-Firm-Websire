import { useTranslation } from 'react-i18next';
import { Link, Outlet } from 'react-router';
import { StampBand } from '@/components/brand/StampBand';
import { Toaster } from '@/components/ui/sonner';
import { AccountMenu } from '@/features/auth/components/AccountMenu';

export function RootLayout() {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:absolute focus:start-4 focus:top-3"
      >
        {t('nav.skipToContent')}
      </a>
      <header className="bg-card">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link to="/" className="type-subheading text-foreground">
            {t('appName')}
          </Link>
          <AccountMenu />
        </div>
        <StampBand />
      </header>
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        <Outlet />
      </main>
      <footer className="border-t bg-card">
        <p className="mx-auto w-full max-w-5xl px-4 py-4 type-small text-muted-foreground sm:px-6">
          {t('disclaimer')}
        </p>
      </footer>
      <Toaster />
    </div>
  );
}
