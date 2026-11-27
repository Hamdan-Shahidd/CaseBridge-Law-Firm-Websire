import { MenuIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';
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

function Links({ className, onClick }: { className: string; onClick?: () => void }) {
  const { t } = useTranslation();
  return LINKS.map(([to, label]) => (
    <li key={to}>
      <NavLink
        to={to}
        onClick={onClick}
        className={({ isActive }) =>
          cn('block rounded-md', className, isActive ? 'bg-muted font-medium' : 'hover:bg-muted/60')
        }
      >
        {t(label)}
      </NavLink>
    </li>
  ));
}

/** The public website's links as a row, on wide screens. */
export function SiteNav() {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('nav.main')} className="hidden lg:block">
      <ul className="flex flex-wrap gap-1">
        <Links className="px-3 py-1.5 text-sm" />
      </ul>
    </nav>
  );
}

/** The same links in a panel behind a "Menu" button, on narrower screens. */
export function SiteMenu() {
  const { t } = useTranslation();
  const dir = useDocumentDirection();
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="icon-lg" className="lg:hidden">
          <MenuIcon aria-hidden="true" />
          <span className="sr-only">{t('nav.menu')}</span>
        </Button>
      </SheetTrigger>
      {/* The panel opens from the end of the line: the right in English, the left in Urdu. */}
      <SheetContent side={dir === 'rtl' ? 'left' : 'right'}>
        <SheetHeader>
          <SheetTitle>{t('nav.menu')}</SheetTitle>
          <SheetDescription>{t('nav.menuDescription')}</SheetDescription>
        </SheetHeader>
        <nav aria-label={t('nav.main')} className="px-2">
          <ul className="flex flex-col gap-1">
            <Links className="px-3 py-3 type-body" onClick={() => setOpen(false)} />
          </ul>
        </nav>
      </SheetContent>
    </Sheet>
  );
}
