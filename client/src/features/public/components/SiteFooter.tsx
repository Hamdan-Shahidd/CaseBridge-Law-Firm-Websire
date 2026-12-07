import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ReachingBridge } from '@/components/brand/ReachingBridge';
import { useFirm } from '@/features/settings/api/settings';
import { useReveal } from '@/lib/motion';
import { cn } from '@/lib/utils';

function LegalLinks({ className }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('nav.footer')} className={className}>
      <ul className="flex flex-wrap justify-center gap-x-6 gap-y-1">
        <li>
          <Link to="/disclaimer" className="link-sweep inline-block py-1">
            {t('public.disclaimer.title')}
          </Link>
        </li>
        <li>
          <Link to="/privacy" className="link-sweep inline-block py-1">
            {t('public.privacy.title')}
          </Link>
        </li>
      </ul>
    </nav>
  );
}

/**
 * The foot of every page. On the public site: the notices, then two halves of a bridge reaching
 * for the product's name between them. Signed-in pages keep only the disclaimer and the legal
 * links.
 */
export function SiteFooter({
  full,
  roomForAssistant,
}: {
  full: boolean;
  roomForAssistant: boolean;
}) {
  const { t } = useTranslation();
  const firm = useFirm();
  const reveal = useReveal<HTMLDivElement>();

  if (!full) {
    return (
      <footer className="dark ink border-t bg-background text-muted-foreground">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-5 type-small sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>{t('disclaimer')}</p>
          <LegalLinks />
        </div>
      </footer>
    );
  }

  return (
    <footer
      className={cn(
        'dark ink relative overflow-hidden bg-background text-foreground',
        roomForAssistant ? 'pb-20 sm:pb-4' : 'pb-4',
      )}
    >
      <div {...reveal}>
        <div className="mx-auto flex max-w-3xl flex-col items-center gap-1 px-4 pt-8 text-center type-small text-muted-foreground">
          <p className="font-medium text-foreground">
            {t('footer.rights', { year: new Date().getFullYear(), firm: firm.name })}
          </p>
          <p>{t('disclaimer')}</p>
          <p lang="ur" dir="rtl" className="ur-echo">
            {t('brand.disclaimerUr')}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-6">
            <LegalLinks />
            <p className="type-caption">{t('brand.platform')}</p>
          </div>
        </div>
        {/* The two halves of the bridge reach for the product's name between them. */}
        <ReachingBridge className="mx-auto mt-6 aspect-[7/1] w-full max-w-4xl text-metal">
          <p
            aria-hidden="true"
            dir="ltr"
            lang="en"
            className="footer-mark pb-[0.08em] font-[family-name:var(--font-serif)] text-[clamp(1.35rem,5vw,3.25rem)] leading-none font-[420] tracking-[-0.03em] whitespace-nowrap select-none"
          >
            {t('brand.product')}
          </p>
        </ReachingBridge>
      </div>
    </footer>
  );
}
