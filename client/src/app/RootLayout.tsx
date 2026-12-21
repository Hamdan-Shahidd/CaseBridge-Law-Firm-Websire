import { useTranslation } from 'react-i18next';
import { Link, Outlet, ScrollRestoration, useLocation, useNavigation } from 'react-router';
import { Emblem } from '@/components/brand/Emblem';
import { LanguageToggle } from '@/components/brand/LanguageToggle';
import { ThemeToggle } from '@/components/brand/ThemeToggle';
import { Toaster } from '@/components/ui/sonner';
import { useAuth } from '@/features/auth/auth-context';
import { AccountMenu } from '@/features/auth/components/AccountMenu';
import { ChatLauncher } from '@/features/chat/components/ChatLauncher';
import { NotificationBell } from '@/features/notifications/components/NotificationBell';
import { ChatwootWidget } from '@/features/support/ChatwootWidget';
import { SiteFooter } from '@/features/public/components/SiteFooter';
import { SiteMenu, SiteNav } from '@/features/public/components/SiteNav';
import { useFirm } from '@/features/settings/api/settings';
import { useScrolled } from '@/lib/motion';
import { cn } from '@/lib/utils';

/** Where a floating button would cover the steps of booking or paying. */
const NO_ASSISTANT = /^\/(book|pay)(\/|$)/;

/** Signed-in areas have their own navigation, so the website's links are left out there. */
const PRIVATE_AREA = /^\/(app|portal)(\/|$)/;

/** Where the live-chat button is left out: the booking and payment steps, and the staff area. */
const NO_LIVE_CHAT = /^\/(book|pay|app)(\/|$)/;

/**
 * A thin bridge-gold line along the top while the next page's code or data loads. It waits a
 * moment before showing, so a quick change never flickers.
 */
function RouteProgress() {
  const { t } = useTranslation();
  const navigation = useNavigation();
  if (navigation.state === 'idle') return null;
  return (
    <div
      role="progressbar"
      aria-label={t('nav.loadingPage')}
      className="fixed inset-x-0 top-0 z-[60] h-0.5 overflow-hidden opacity-0 animate-[cb-fade_200ms_ease-out_150ms_forwards]"
    >
      <div className="h-full w-full origin-left bg-metal animate-[cb-progress_1.1s_var(--ease-bridge)_infinite]" />
    </div>
  );
}

/** The site's own header, in the page's theme, with the emblem; it tightens as the page scrolls. */
function SiteHeader({ isPublic }: { isPublic: boolean }) {
  const auth = useAuth();
  const firm = useFirm();
  const scrolled = useScrolled();

  return (
    <header
      data-scrolled={scrolled || undefined}
      className="sticky top-0 z-40 border-b border-transparent bg-background/85 text-foreground backdrop-blur-md transition-[border-color] duration-500 data-scrolled:border-border"
    >
      <div
        className={cn(
          'mx-auto flex w-full items-center gap-x-3 px-4 transition-[padding] duration-500 ease-[var(--ease-bridge)] sm:gap-x-6 sm:px-6',
          isPublic ? 'max-w-6xl' : 'max-w-5xl',
          scrolled ? 'py-2.5' : 'py-4 sm:py-5',
        )}
      >
        <Link to="/" className="group me-auto flex min-w-0 items-center gap-3 text-foreground">
          <Emblem
            className={cn(
              'text-metal transition-[width] duration-500 ease-[var(--ease-bridge)]',
              scrolled ? 'w-6' : 'w-7 sm:w-8',
            )}
          />
          {/* Long firm names wrap to a second line on phones rather than lose their end. */}
          <span className="type-wordmark line-clamp-2 text-[0.8rem] leading-snug sm:text-[0.95rem]">
            <bdi>{firm.name}</bdi>
          </span>
        </Link>
        {isPublic && <SiteNav />}
        {/* On a phone the public menu panel carries it, to leave room for the firm's name. */}
        <LanguageToggle />
        <ThemeToggle className={isPublic ? 'hidden sm:inline-flex' : undefined} />
        {auth.status === 'authenticated' && <NotificationBell />}
        <AccountMenu />
        {isPublic && <SiteMenu />}
      </div>
    </header>
  );
}

export function RootLayout() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const isPublic = !PRIVATE_AREA.test(pathname);
  const isHome = pathname === '/';
  const assistant = isPublic && !NO_ASSISTANT.test(pathname);
  // Live chat is for the website and the client portal; staff work in /app, and booking and
  // paying keep their corners free.
  const liveChat = !NO_LIVE_CHAT.test(pathname);

  return (
    // Clip, not hide: full-width bands may reach the edge without a sideways scroll.
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:start-4 focus:top-3"
      >
        {t('nav.skipToContent')}
      </a>
      <RouteProgress />
      <SiteHeader isPublic={isPublic} />
      {/* Signed-in pages load in several steps. Keeping them a screen high keeps the footer out
          of sight until then, so it does not jump down the page. */}
      <main
        id="main"
        tabIndex={-1}
        className={cn(
          'w-full flex-1 outline-none',
          !isHome && 'mx-auto px-4 py-8 sm:px-6',
          !isHome && (isPublic ? 'max-w-6xl' : 'max-w-5xl'),
          !isPublic && 'min-h-dvh',
        )}
      >
        {/* Each page settles in as it opens. */}
        <div key={pathname} className="animate-[cb-fade_600ms_var(--ease-bridge)_both]">
          <Outlet />
        </div>
      </main>
      <SiteFooter full={isPublic} roomForAssistant={assistant} />
      {assistant && <ChatLauncher />}
      <ChatwootWidget visible={liveChat} />
      <Toaster />
      {/* A new page opens at its top; Back returns to where the reader was. */}
      <ScrollRestoration />
    </div>
  );
}
