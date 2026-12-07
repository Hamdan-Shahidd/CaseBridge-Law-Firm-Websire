import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BridgeLine } from '@/components/brand/BridgeLine';
import { useFirm } from '@/features/settings/api/settings';
import { introDelay } from '@/lib/motion';

/**
 * The opening of each inner page of the public site: a Dark Grey band the full width of the
 * window, the title in Fraunces, and a bridge line drawing beneath. It takes the place of
 * PageHeader on public pages, with the same props.
 */
export function PublicHeader({
  title,
  lead,
  kicker,
  children,
}: {
  title: string;
  lead?: string;
  kicker?: string;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const firm = useFirm();
  const delay = introDelay();
  const step = (index: number) => ({ '--delay': `${delay}ms`, '--i': index }) as CSSProperties;

  return (
    <header className="dark bleed relative isolate -mt-8 mb-6 overflow-hidden bg-background text-foreground">
      <div
        aria-hidden="true"
        className="lattice absolute inset-y-0 end-0 -z-10 w-1/2 text-metal opacity-[0.1] [mask-image:linear-gradient(to_left,black,transparent)] rtl:[mask-image:linear-gradient(to_right,black,transparent)]"
      />
      <div className="mx-auto flex w-full max-w-6xl flex-col items-start gap-6 px-4 pt-16 pb-10 sm:px-6 sm:pt-24">
        <p className="type-label animate-rise text-muted-foreground" style={step(0)}>
          {kicker ?? t('public.home.kicker', { city: firm.city })}
        </p>
        <h1 className="type-title max-w-[20ch] animate-rise" style={step(1)} dir="auto">
          {title}
        </h1>
        {lead && (
          <p className="type-lead max-w-[56ch] text-foreground/75 animate-rise" style={step(2)}>
            {lead}
          </p>
        )}
        {children && (
          <div className="animate-rise" style={step(3)}>
            {children}
          </div>
        )}
        <div
          className="draw-now w-full pt-6"
          style={{ '--delay': `${delay + 200}ms` } as CSSProperties}
        >
          <BridgeLine />
        </div>
      </div>
    </header>
  );
}
