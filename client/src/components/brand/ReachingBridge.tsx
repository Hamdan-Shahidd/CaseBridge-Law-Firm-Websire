import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';

/*
 * Half of a Mughal viaduct, drawn once in a 600 × 260 box: parapet and deck rising toward the
 * middle, piers, multifoil (cusped) arches as on Lahore's old gateways, and the river beneath.
 * The far end stops in mid-air, reaching for the other half.
 */
const W = 600;
const deckY = (x: number, lift = 0) => {
  const t = x / W;
  return (1 - t) ** 2 * (84 - lift) + 2 * t * (1 - t) * (66 - lift) + t ** 2 * (60 - lift);
};

const SPRING = 158; // where the arches spring from the piers
const WATER = 232;
const PIERS = [0, 150, 300, 450];
const PIER = 20;

/** A pointed arch whose edge is a run of small lobes, the cusps pointing inward. */
function multifoil(left: number, right: number): string {
  const span = right - left;
  const middle = (left + right) / 2;
  const apex = deckY(middle) + 20;
  const lobes = 7;
  const points: [number, number][] = [];
  for (let i = 0; i <= lobes; i++) {
    const a = (i / lobes) * Math.PI;
    // A slightly pointed curve: the top is pulled up into a tip.
    const x = middle - Math.cos(a) * (span / 2);
    const rise = Math.sin(a) ** 0.8;
    const tip = Math.max(0, 1 - Math.abs(i / lobes - 0.5) * 2) ** 3 * 10;
    points.push([x, SPRING - rise * (SPRING - apex - 10) - tip]);
  }
  let d = `M${left} ${WATER} L${left} ${SPRING}`;
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i - 1] ?? [0, 0];
    const [x2, y2] = points[i] ?? [0, 0];
    const r = Math.hypot(x2 - x1, y2 - y1) * 0.62;
    d += ` A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }
  return `${d} L${right} ${WATER}`;
}

function curve(lift: number): string {
  return `M0 ${84 - lift} Q300 ${66 - lift} ${W} ${60 - lift}`;
}

const balusters = Array.from({ length: 24 }, (_, i) => 12 + i * 24.5).map(
  (x) => `M${x.toFixed(1)} ${deckY(x, 14).toFixed(1)} V${deckY(x).toFixed(1)}`,
);

const piers = PIERS.flatMap((x) => [
  `M${x} ${deckY(x).toFixed(1)} V${WATER}`,
  `M${x + PIER} ${deckY(x + PIER).toFixed(1)} V${WATER}`,
]);

const arches = PIERS.slice(0, -1).map((x, i) => multifoil(x + PIER, (PIERS[i + 1] ?? W) - 0));

// The last span: half an arch that springs from the pier and rises into the deck at the very end.
const last = PIERS[PIERS.length - 1] ?? 450;
const reach = `M${last + PIER} ${WATER} L${last + PIER} ${SPRING} C${last + PIER} ${SPRING - 50} ${W - 70} ${deckY(W) + 26} ${W} ${deckY(W) + 18}`;

const apexes = PIERS.slice(0, -1).map((x, i) => {
  const middle = (x + PIER + (PIERS[i + 1] ?? W)) / 2;
  const y = deckY(middle) + 8;
  return `M${middle} ${y - 5} L${middle + 4} ${y} L${middle} ${y + 5} L${middle - 4} ${y} Z`;
});

// The river: three slow ripples, each line one long run of small waves.
const waves = [0, 10, 20].map(
  (dy, i) => `M${-40 + i * 13} ${WATER + 8 + dy} ${'q 12 -4 24 0 t 24 0 '.repeat(14).trim()}`,
);

function Half({ mirrored, className }: { mirrored?: boolean; className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${W} 260`}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('reach-half overflow-visible', mirrored && '-scale-x-100', className)}
    >
      <g strokeWidth={1.3} vectorEffect="non-scaling-stroke">
        <path pathLength={1} d={curve(14)} />
        <path pathLength={1} d={curve(0)} />
        <path pathLength={1} d={curve(-8)} strokeOpacity={0.5} />
        {balusters.map((d) => (
          <path key={d} pathLength={1} d={d} strokeOpacity={0.55} />
        ))}
        {piers.map((d) => (
          <path key={d} pathLength={1} d={d} />
        ))}
        {arches.map((d) => (
          <path key={d} pathLength={1} d={d} />
        ))}
        <path pathLength={1} d={reach} />
        <path pathLength={1} d={`M${W} ${deckY(W, 14) - 6} V${deckY(W) + 18}`} />
      </g>
      <g fill="currentColor" stroke="none" className="reach-keys">
        {apexes.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <g strokeWidth={1} strokeOpacity={0.4} className="reach-water">
        {waves.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  );
}

/**
 * Two halves of a bridge over the Ravi, reaching toward each other from either side, with the
 * keystone waiting in the gap: client and counsel, the brand's idea. It draws itself when its
 * section is revealed, and `pull` (0 to 1) brings the halves closer, for a pointer near the middle.
 */
export function ReachingBridge({
  className,
  pull = 0,
  children,
}: {
  className?: string;
  pull?: number;
  /** Set in the gap between the halves, under the keystone. */
  children?: React.ReactNode;
}) {
  return (
    <div
      aria-hidden="true"
      dir="ltr"
      className={cn('reach pointer-events-none relative', className)}
      style={{ '--pull': pull } as CSSProperties}
    >
      <div className="reach-left absolute bottom-0 left-0 w-[34%]">
        <Half className="w-full" />
      </div>
      <div className="reach-right absolute right-0 bottom-0 w-[34%]">
        <Half mirrored className="w-full" />
      </div>
      <span className="reach-keystone absolute top-[10%] left-1/2 size-2.5 -translate-x-1/2 rotate-45 bg-current sm:size-3" />
      {children && (
        <div className="absolute inset-x-[34%] bottom-0 flex items-end justify-center">
          {children}
        </div>
      )}
    </div>
  );
}
