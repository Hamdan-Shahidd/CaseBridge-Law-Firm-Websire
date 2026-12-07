import { useId } from 'react';
import { cn } from '@/lib/utils';
import { Emblem } from './Emblem';

const TICKS = 60;

/**
 * The circular seal (brand section 01): the firm's name in Fraunces caps around a ring of 60
 * pier ticks, the emblem at the centre. It identifies; it never endorses, ranks or certifies.
 * Decorative: the same words are always on the page as text.
 */
export function Seal({
  words,
  className,
  turning = false,
}: {
  /** Set around the ring, such as the firm's name and city. */
  words: string;
  className?: string;
  /** Turns slowly, once a minute. Stops for anyone who prefers less motion. */
  turning?: boolean;
}) {
  const id = useId();
  const ring = `${words} • `.repeat(Math.max(1, Math.round(56 / (words.length + 3))));

  return (
    <div aria-hidden="true" className={cn('relative aspect-square text-metal', className)}>
      <svg
        viewBox="0 0 200 200"
        className={cn(
          'absolute inset-0 size-full',
          turning && 'animate-[cb-turn_60s_linear_infinite] motion-reduce:animate-none',
        )}
      >
        <defs>
          <path id={id} d="M100 100m-78 0a78 78 0 1 1 156 0a78 78 0 1 1-156 0" />
        </defs>
        <circle cx="100" cy="100" r="97" fill="none" stroke="currentColor" strokeWidth="1" />
        <circle cx="100" cy="100" r="60" fill="none" stroke="currentColor" strokeWidth="1" />
        {Array.from({ length: TICKS }, (_, index) => (
          <line
            key={index}
            x1="100"
            y1="5"
            x2="100"
            y2={index % 5 === 0 ? 13 : 10}
            stroke="currentColor"
            strokeWidth="1"
            transform={`rotate(${(360 / TICKS) * index} 100 100)`}
          />
        ))}
        <text
          fill="currentColor"
          fontFamily="var(--font-serif)"
          fontSize="12.5"
          letterSpacing="3.2"
          fontWeight="500"
        >
          <textPath href={`#${id}`} textLength="486" lengthAdjust="spacing">
            {ring.toUpperCase()}
          </textPath>
        </text>
      </svg>
      <Emblem className="absolute top-1/2 left-1/2 w-[22%] -translate-x-1/2 -translate-y-1/2" />
    </div>
  );
}
