import { MenuIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink } from 'react-router';
import { BridgeLine } from '@/components/brand/BridgeLine';
import { ThemeToggle } from '@/components/brand/ThemeToggle';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { useDocumentDirection } from '@/lib/document-direction';
import { cn } from '@/lib/utils';

const LINKS = [
  ['/practice-areas', 'nav.practiceAreas'],
  ['/lawyers', 'nav.lawyers'],
  ['/legal-updates', 'nav.legalUpdates'],
  ['/about', 'nav.about'],
  ['/contact', 'nav.contact'],
] as const;

/** The public website's links as a row, on wide screens. */
export function SiteNav() {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('nav.main')} className="hidden xl:block">
      <ul className="flex items-center gap-6 whitespace-nowrap">
        {LINKS.map(([to, label]) => (
          <li key={to}>
            <NavLink
              to={to}
              className={({ isActive }) =>
                cn(
                  'link-sweep py-1 text-sm transition-colors',
                  isActive ? 'text-foreground' : 'text-foreground/75 hover:text-foreground',
                )
              }
            >
              {t(label)}
            </NavLink>
          </li>
        ))}
        <li>
          <Button asChild size="sm" className="ms-2 px-4">
            <Link to="/book">{t('public.bookConsultation')}</Link>
          </Button>
        </li>
      </ul>
    </nav>
  );
}

/** The same links in a full-height panel behind a "Menu" button, on narrower screens. */
export function SiteMenu() {
  const { t } = useTranslation();
  const dir = useDocumentDirection();
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="icon-lg" className="xl:hidden">
          <MenuIcon aria-hidden="true" />
          <span className="sr-only">{t('nav.menu')}</span>
        </Button>
      </SheetTrigger>
      {/* The panel opens from the end of the line: the right in English, the left in Urdu. */}
      <SheetContent
        side={dir === 'rtl' ? 'left' : 'right'}
        className="dark border-border bg-background text-foreground data-[side=left]:w-full data-[side=right]:w-full data-[side=left]:sm:max-w-md data-[side=right]:sm:max-w-md"
      >
        <SheetHeader>
          <SheetTitle className="type-label text-muted-foreground">{t('nav.menu')}</SheetTitle>
          <SheetDescription className="sr-only">{t('nav.menuDescription')}</SheetDescription>
        </SheetHeader>
        <nav aria-label={t('nav.main')} className="flex flex-1 flex-col gap-8 px-6 pb-8">
          <ul className="flex flex-col">
            {LINKS.map(([to, label], index) => (
              <li
                key={to}
                className="animate-rise border-b border-border"
                style={{ '--i': index } as React.CSSProperties}
              >
                <NavLink
                  to={to}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex items-baseline gap-4 py-4 font-display text-3xl transition-colors',
                      isActive ? 'text-foreground' : 'text-foreground/80 hover:text-foreground',
                    )
                  }
                >
                  <span className="type-figures text-sm text-muted-foreground italic">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  {t(label)}
                </NavLink>
              </li>
            ))}
          </ul>
          <BridgeLine className="draw-now" />
          <div className="flex items-center justify-between gap-4">
            <Button asChild size="lg">
              <Link to="/book" onClick={() => setOpen(false)}>
                {t('public.bookConsultation')}
              </Link>
            </Button>
            <ThemeToggle className="sm:hidden" />
          </div>
        </nav>
      </SheetContent>
    </Sheet>
  );
}
