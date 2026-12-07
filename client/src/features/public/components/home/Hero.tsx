import { ArrowRightIcon } from 'lucide-react';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { useFirm } from '@/features/settings/api/settings';
import { introDelay } from '@/lib/motion';
import { usePracticeAreas } from '../../api/content';
import { AreaMarquee } from './AreaMarquee';

/**
 * The front page's opening, after the owner's reference design: Islamabad at dawn (Faisal
 * Mosque, the city's towers and the Supreme Court of Pakistan), with the firm's name set large
 * in the sky above it and a moving band of practice areas beneath. The photograph's own sky is
 * continued upward by a gradient sampled from it, so the type sits on clean sky.
 */
export function Hero() {
  const { t } = useTranslation();
  const firm = useFirm();
  const delay = introDelay();
  const areas = usePracticeAreas();
  const step = (index: number) => ({ '--i': index, '--delay': `${delay}ms` }) as CSSProperties;

  return (
    <section aria-labelledby="hero-title" className="hero-dawn relative isolate overflow-hidden">
      {/* Above the photograph, which is pulled up beneath: without this it covers the buttons. */}
      <div className="relative z-10 mx-auto flex w-full max-w-4xl flex-col items-center gap-5 px-4 pt-10 text-center sm:px-6 sm:pt-14">
        <p
          className="flex items-center gap-4 type-label text-foreground animate-rise"
          style={step(0)}
        >
          <span aria-hidden="true" className="h-px w-10 bg-metal sm:w-24" />
          {t('public.home.kicker', { city: firm.city })}
          <span aria-hidden="true" className="h-px w-10 bg-metal sm:w-24" />
        </p>
        <h1
          id="hero-title"
          className="max-w-[16ch] font-display text-[clamp(2.4rem,6.4vw,5.25rem)] leading-[1.02] font-[560] tracking-[-0.02em] text-balance text-primary [font-variation-settings:'opsz'_144] dark:text-foreground"
        >
          <span className="block overflow-hidden pb-[0.06em]">
            <span className="block animate-line-in" style={step(1)}>
              <bdi>{firm.name}</bdi>
            </span>
          </span>
        </h1>
        <p
          className="font-display text-xl text-foreground italic animate-rise sm:text-2xl"
          style={step(3)}
        >
          {t('brand.tagline')}
        </p>
        <div
          className="flex flex-wrap items-center justify-center gap-3 pt-1 animate-rise"
          style={step(4)}
        >
          <Button asChild size="lg" variant="gold" className="group rounded-md px-6">
            <Link to="/practice-areas">
              {t('public.home.exploreAreas')}
              <ArrowRightIcon
                aria-hidden="true"
                className="transition-transform duration-500 group-hover:translate-x-0.5 rtl:-scale-x-100"
              />
            </Link>
          </Button>
          <Link to="/book" className="link-sweep px-3 py-2 text-sm font-medium">
            {t('public.bookConsultation')}
          </Link>
        </div>
      </div>

      {/* Islamabad at dawn. Decorative: the words above say what the page is. On a phone the
          picture is pinned to the Supreme Court and its flag. */}
      <div
        className="hero-photo pointer-events-none relative -mt-6 h-[clamp(14rem,27vw,26rem)] w-full sm:-mt-10"
        style={step(5)}
      >
        <img
          src="/images/hero-islamabad.webp"
          alt=""
          width={981}
          height={290}
          fetchPriority="high"
          decoding="async"
          className="size-full object-cover object-[88%_100%] sm:object-bottom"
        />
      </div>
      <AreaMarquee areas={areas.data?.items ?? []} />
    </section>
  );
}
