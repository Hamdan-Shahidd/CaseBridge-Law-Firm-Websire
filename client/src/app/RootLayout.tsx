import { useTranslation } from 'react-i18next';
import { Link, Outlet, useLocation } from 'react-router';
import { StampBand } from '@/components/brand/StampBand';
import { Toaster } from '@/components/ui/sonner';
import { FIRM } from '@/config/firm';
import { AccountMenu } from '@/features/auth/components/AccountMenu';
import { SiteMenu, SiteNav } from '@/features/public/components/SiteNav';

/** Signed-in areas have their own navigation, so the website's links are left out there. */
const PRIVATE_AREA = /^\/(app|portal)(\/|$)/;

export function RootLayout() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const isPublic = !PRIVATE_AREA.test(pathname);

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:absolute focus:start-4 focus:top-3"
      >
        {t('nav.skipToContent')}
      </a>
      <header className="bg-card">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-2 gap-y-2 px-4 py-3 sm:gap-x-4 sm:px-6">
          <Link
            to="/"
            className="me-auto grow basis-28 type-body font-semibold text-foreground sm:type-subheading"
          >
            <bdi>{FIRM.name}</bdi>
          </Link>
          {isPublic && <SiteNav />}
          <AccountMenu />
          {isPublic && <SiteMenu />}
        </div>
        <StampBand />
      </header>
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        <Outlet />
      </main>
      <footer className="border-t bg-card">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-4 type-small text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>{t('disclaimer')}</p>
          <nav aria-label={t('nav.footer')}>
            <ul className="flex gap-4">
              <li>
                <Link to="/disclaimer" className="inline-block py-1 underline underline-offset-4">
                  {t('public.disclaimer.title')}
                </Link>
              </li>
              <li>
                <Link to="/privacy" className="inline-block py-1 underline underline-offset-4">
                  {t('public.privacy.title')}
                </Link>
              </li>
            </ul>
          </nav>
        </div>
      </footer>
      <Toaster />
    </div>
  );
}
