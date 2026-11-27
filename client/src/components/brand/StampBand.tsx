import { useId } from 'react';
import { cn } from '@/lib/utils';

const TILE = 48;
const HEIGHT = 12;

/** One wave across a tile, drawn with short straight segments. */
function wave(phase: number, amplitude: number): string {
  const points: string[] = [];
  for (let x = 0; x <= TILE; x += 2) {
    const y = HEIGHT / 2 + amplitude * Math.sin((2 * Math.PI * x) / TILE + phase);
    points.push(`${x === 0 ? 'M' : 'L'}${x} ${y.toFixed(2)}`);
  }
  return points.join(' ');
}

// Four interlaced waves, a quarter turn apart, plus two flatter ones between them.
const STRANDS = [
  wave(0, 4.5),
  wave(Math.PI / 2, 4.5),
  wave(Math.PI, 4.5),
  wave((3 * Math.PI) / 2, 4.5),
  wave(Math.PI / 4, 2),
  wave((5 * Math.PI) / 4, 2),
];

/**
 * The CaseBridge signature: a guilloche band like the security border printed on Pakistani stamp
 * paper, which clients know as the mark of an official legal document. Decorative only, so hidden
 * from screen readers. Use it once per page, along the top edge (the site header does this).
 */
export function StampBand({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={cn('block h-3 w-full text-stamp', className)}
      preserveAspectRatio="none"
    >
      <defs>
        <pattern id={id} width={TILE} height={HEIGHT} patternUnits="userSpaceOnUse">
          {STRANDS.map((d, index) => (
            <path
              key={index}
              d={d}
              fill="none"
              stroke="currentColor"
              strokeWidth={index < 4 ? 0.7 : 0.5}
              strokeOpacity={index < 4 ? 0.55 : 0.35}
            />
          ))}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
