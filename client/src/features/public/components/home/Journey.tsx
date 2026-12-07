import { ArrowDownIcon, ArrowRightIcon } from 'lucide-react';
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { useDocumentDirection } from '@/lib/document-direction';
import { useReveal } from '@/lib/motion';
import { cn } from '@/lib/utils';
import type { StoryStage } from './story/stage';

interface Step {
  title: string;
  short: string;
  ur: string;
  body: string;
  scene: string;
}

type Side = 'start' | 'end' | 'top';

/** Where each part of the story is read, as fractions of the scroll, and where its words sit. */
const INTRO = { from: 0, to: 0.1, side: 'start' as Side };
const CHAPTERS: { from: number; to: number; side: Side }[] = [
  { from: 0.12, to: 0.25, side: 'end' },
  { from: 0.26, to: 0.39, side: 'start' },
  { from: 0.4, to: 0.52, side: 'end' },
  { from: 0.54, to: 0.69, side: 'top' },
  { from: 0.7, to: 0.83, side: 'top' },
  { from: 0.84, to: 0.94, side: 'start' },
];
const OUTRO = { from: 0.955, to: 1.01, side: 'end' as Side };

/** Hearing changes are the one place Signal Rust belongs. */
const SIGNAL_STEP = 4;

const SIDE_CLASS: Record<Side, string> = {
  start: 'md:start-0 md:top-1/2 md:-translate-y-1/2 md:max-w-md md:ps-12 lg:ps-20',
  end: 'md:end-0 md:top-1/2 md:-translate-y-1/2 md:max-w-md md:pe-12 lg:pe-20',
  top: 'md:start-0 md:top-24 md:max-w-xl md:ps-12 lg:ps-20',
};

/** The motion story needs WebGL and a reader who welcomes motion; otherwise a plain list. */
function canTellStory(): boolean {
  if (typeof matchMedia !== 'function') return false;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  try {
    const probe = document.createElement('canvas');
    return Boolean(probe.getContext('webgl2') ?? probe.getContext('webgl'));
  } catch {
    return false;
  }
}

const stateOf = (progress: number, from: number, to: number) =>
  progress < from ? 'before' : progress > to ? 'after' : 'active';

/** A heading whose words rise out of their own slots when its panel becomes active. */
function Words({ text }: { text: string }) {
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {text.split(' ').map((word, index) => (
          <Fragment key={`${word}-${index}`}>
            <span className="story-word">
              <span style={{ '--w': index } as CSSProperties}>{word}</span>
            </span>{' '}
          </Fragment>
        ))}
      </span>
    </>
  );
}

function Panel({ state, side, children }: { state: string; side: Side; children: ReactNode }) {
  return (
    <article
      data-state={state}
      aria-hidden={state !== 'active'}
      className={cn(
        'story-panel absolute inset-x-0 top-20 flex flex-col items-start gap-4 px-5 md:inset-x-auto',
        SIDE_CLASS[side],
      )}
    >
      {children}
    </article>
  );
}

function Scene({ text, signal }: { text: string; signal: boolean }) {
  return (
    <p
      className={cn(
        'story-fade flex items-center gap-3 rounded-md border px-3 py-2 type-small font-medium backdrop-blur-sm',
        signal
          ? 'border-signal/50 bg-signal-muted/80 text-signal'
          : 'border-border bg-card/70 text-foreground',
      )}
    >
      <span
        aria-hidden="true"
        className={cn('size-2 rounded-full', signal ? 'bg-signal' : 'bg-metal')}
      />
      {text}
    </p>
  );
}

/**
 * How a matter moves, told as a story while the page holds still: a case file on a desk turns,
 * opens, sends its pages up to be read, lines them up as a timeline, lifts out the hearing that
 * moved, and is sealed. The words for each chapter rise in beside it. Scrolling drives it all.
 */
function Story({ steps }: { steps: Step[] }) {
  const { t } = useTranslation();
  const track = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<StoryStage | null>(null);
  const [progress, setProgress] = useState(0);
  const dir = useDocumentDirection();

  // Read the scroll: the stage and the rail follow every frame; React only hears about it when
  // a panel's state changes, so the page re-renders a handful of times, not on every frame.
  useEffect(() => {
    const element = track.current;
    if (!element) return;
    let frame = 0;
    let last = '';
    const read = () => {
      frame = 0;
      const box = element.getBoundingClientRect();
      const span = Math.max(1, box.height - window.innerHeight);
      const p = Math.min(1, Math.max(0, -box.top / span));
      pin.current?.style.setProperty('--story', p.toFixed(4));
      stage.current?.setProgress(p);
      const states = [INTRO, ...CHAPTERS, OUTRO]
        .map((part) => stateOf(p, part.from, part.to))
        .join();
      if (states !== last) {
        last = states;
        setProgress(p);
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  // Load three.js and build the stage only when the story is near, and pause it when it is not.
  useEffect(() => {
    const element = track.current;
    const surface = canvas.current;
    if (!element || !surface) return;
    let disposed = false;
    let loading = false;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const near = Boolean(entry?.isIntersecting);
        if (near && !stage.current && !loading) {
          loading = true;
          void import('./story/stage').then(({ createStoryStage }) => {
            if (disposed) return;
            try {
              stage.current = createStoryStage(surface);
              const box = element.getBoundingClientRect();
              const span = Math.max(1, box.height - window.innerHeight);
              stage.current.setProgress(Math.min(1, Math.max(0, -box.top / span)));
            } catch {
              // No WebGL after all: the words still tell the story.
            }
          });
        }
        if (near) stage.current?.play();
        else stage.current?.pause();
      },
      { rootMargin: '100% 0px' },
    );
    observer.observe(element);
    const resize = () => stage.current?.resize();
    window.addEventListener('resize', resize);
    return () => {
      disposed = true;
      observer.disconnect();
      window.removeEventListener('resize', resize);
      stage.current?.dispose();
      stage.current = null;
    };
  }, []);

  const parts = [INTRO, ...CHAPTERS, OUTRO];
  const active = parts.find((part) => stateOf(progress, part.from, part.to) === 'active');
  useEffect(() => {
    // In Urdu the page is mirrored, so the words and the file change sides.
    const mirror = dir === 'rtl' ? -1 : 1;
    stage.current?.setSide(
      mirror * (active?.side === 'start' ? -1 : active?.side === 'end' ? 1 : 0),
    );
  }, [active, dir]);

  const goTo = (index: number) => {
    const element = track.current;
    const chapter = CHAPTERS[index];
    if (!element || !chapter) return;
    const span = element.offsetHeight - window.innerHeight;
    const top = element.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + span * ((chapter.from + chapter.to) / 2), behavior: 'smooth' });
  };

  return (
    <section
      ref={track}
      aria-labelledby="journey-title"
      className="dark relative h-[800vh] bg-background text-foreground"
    >
      <div ref={pin} className="story-pin sticky top-0 h-svh overflow-hidden">
        <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />

        <Panel state={stateOf(progress, INTRO.from, INTRO.to)} side={INTRO.side}>
          <p className="story-fade type-label text-metal">{t('public.home.journeyLabel')}</p>
          <h2 id="journey-title" className="type-display text-[clamp(2.4rem,5.4vw,4.5rem)]">
            <Words text={t('public.home.storyIntro')} />
          </h2>
          <p className="story-fade type-lead max-w-[42ch] text-muted-foreground">
            {t('public.home.journeyLead')}
          </p>
          <p className="story-fade flex items-center gap-2 type-label text-metal">
            <ArrowDownIcon aria-hidden="true" className="size-3.5 animate-bounce" />
            {t('public.home.storyHint')}
          </p>
        </Panel>

        {steps.map((step, index) => {
          const part = CHAPTERS[index] ?? CHAPTERS[0];
          if (!part) return null;
          return (
            <Panel key={step.title} state={stateOf(progress, part.from, part.to)} side={part.side}>
              <p className="story-fade flex items-center gap-3 type-label text-metal">
                {t('public.home.journeyChapter', { number: String(index + 1).padStart(2, '0') })}
                <span aria-hidden="true">·</span>
                {step.short}
                <span
                  lang="ur"
                  dir="rtl"
                  className="ur-echo type-nastaliq text-sm tracking-normal normal-case"
                >
                  {step.ur}
                </span>
              </p>
              <h3 className="type-title text-[clamp(2rem,4.2vw,3.4rem)]">
                <Words text={step.title} />
              </h3>
              <p className="story-fade type-body max-w-[46ch] text-muted-foreground">{step.body}</p>
              <Scene text={step.scene} signal={index === SIGNAL_STEP} />
            </Panel>
          );
        })}

        <Panel state={stateOf(progress, OUTRO.from, OUTRO.to)} side={OUTRO.side}>
          <p className="type-title text-[clamp(2rem,4.2vw,3.4rem)] italic">
            <Words text={t('public.home.journeyEnd')} />
          </p>
          <div className="story-fade">
            <Button asChild size="lg" variant="gold" className="group px-6">
              <Link to="/book">
                {t('public.bookConsultation')}
                <ArrowRightIcon
                  aria-hidden="true"
                  className="transition-transform duration-500 group-hover:translate-x-0.5 rtl:-scale-x-100"
                />
              </Link>
            </Button>
          </div>
        </Panel>

        {/* The chapters along the foot, the gold line filling as the story goes. */}
        <nav
          aria-label={t('public.home.storyRail')}
          className="absolute inset-x-0 bottom-20 mx-auto w-full max-w-3xl px-5 sm:bottom-6"
        >
          <div aria-hidden="true" className="relative mb-3 h-px bg-border">
            <span className="story-rail absolute inset-y-0 start-0 bg-metal" />
          </div>
          <ol className="grid grid-cols-6 gap-1">
            {steps.map((step, index) => {
              const part = CHAPTERS[index];
              const on = part && stateOf(progress, part.from, part.to) === 'active';
              return (
                <li key={step.short}>
                  <button
                    type="button"
                    onClick={() => goTo(index)}
                    aria-current={on ? 'step' : undefined}
                    aria-label={t('public.home.storyGoTo', { number: index + 1, name: step.short })}
                    className={cn(
                      'w-full truncate py-1 text-center type-label transition-colors',
                      on ? 'text-metal' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {step.short}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      </div>
    </section>
  );
}

/** The same story as a plain list, for reduced motion or a browser without WebGL. */
function StoryList({ steps }: { steps: Step[] }) {
  const { t } = useTranslation();
  const reveal = useReveal<HTMLDivElement>();
  return (
    <section aria-labelledby="journey-title" className="dark bg-background text-foreground">
      <div {...reveal} className="mx-auto flex w-full max-w-5xl flex-col gap-12 px-4 py-24 sm:px-6">
        <div className="flex flex-col gap-4">
          <p className="type-label text-metal">{t('public.home.journeyLabel')}</p>
          <h2 id="journey-title" className="type-title max-w-[20ch]">
            {t('public.home.storyIntro')}
          </h2>
          <p className="type-lead max-w-[52ch] text-muted-foreground">
            {t('public.home.journeyLead')}
          </p>
        </div>
        <ol className="grid gap-6 md:grid-cols-2">
          {steps.map((step, index) => (
            <li
              key={step.title}
              data-stagger
              style={{ '--i': index } as CSSProperties}
              className="flex flex-col gap-3 rounded-lg border border-border bg-card p-6"
            >
              <p className="type-label text-metal">
                {t('public.home.journeyChapter', { number: String(index + 1).padStart(2, '0') })} ·{' '}
                {step.short}
              </p>
              <h3 className="type-heading">{step.title}</h3>
              <p className="type-body text-muted-foreground">{step.body}</p>
              <Scene text={step.scene} signal={index === SIGNAL_STEP} />
            </li>
          ))}
        </ol>
        <div className="flex flex-col items-start gap-4">
          <p className="font-display text-2xl italic">{t('public.home.journeyEnd')}</p>
          <Button asChild size="lg" variant="gold">
            <Link to="/book">{t('public.bookConsultation')}</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

export function Journey() {
  const { t } = useTranslation();
  const steps = t('public.home.journey', { returnObjects: true }) as Step[];
  const [motion] = useState(canTellStory);
  return motion ? <Story steps={steps} /> : <StoryList steps={steps} />;
}
