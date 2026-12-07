import { cn } from '@/lib/utils';
import { EMBLEM_KEYSTONE, EMBLEM_STROKES } from './emblem-paths';

/**
 * The Bridge-Shield (brand section 01): a shield whose interior is a bridge, with deck, arch,
 * piers and a keystone at the apex. Strokes take the current colour, so it is Soft Gold on dark
 * fields and Dark Grey on light ones. Never stretched, rotated, glowed or shadowed.
 */
const PARTS = EMBLEM_STROKES;
const KEYSTONE = EMBLEM_KEYSTONE;

export function Emblem({
  className,
  draw = false,
  title,
}: {
  className?: string;
  /** Draws itself stroke by stroke when it first appears. */
  draw?: boolean;
  /** Spoken name, when the emblem stands alone as a link or logo. */
  title?: string;
}) {
  return (
    <svg
      viewBox="0 0 40 47"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="square"
      strokeLinejoin="miter"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      focusable="false"
      className={cn('shrink-0', className)}
    >
      {PARTS.map((d, index) => (
        <path
          key={d}
          d={d}
          pathLength={1}
          className={draw ? 'animate-[cb-stroke_1200ms_var(--ease-bridge)_both]' : undefined}
          style={draw ? { strokeDasharray: 1, animationDelay: `${index * 110}ms` } : undefined}
        />
      ))}
      <path
        d={KEYSTONE}
        fill="currentColor"
        stroke="none"
        className={
          draw ? 'animate-[cb-fade_600ms_ease-out_both] [animation-delay:900ms]' : undefined
        }
      />
    </svg>
  );
}
